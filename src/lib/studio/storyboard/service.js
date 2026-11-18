import { z } from "zod";
import { icons } from "lucide-react";
import { LessonContentSchema } from "@/lib/studio/schemas";
import { hasOpenRouter } from "@/lib/studio/config";
import { generateStructured, StudioAIError } from "@/mastra/studio/generate-structured";
import {
  getStudioLesson,
  getStudioProject,
  studioSession,
  syllabusEntry,
  updateStudioLesson,
} from "@/repositories/studio-repository";
import {
  AI_MAX_SCENES,
  CompleteStoryboardSchema,
  ERROR_PREFIX,
  NarrationPassSchema,
  PlannedStoryboardSchema,
  cleanNarration,
  estimateSeconds,
  isGenerating,
  normalizeStoryboard,
  validateStoryboard,
} from "@/lib/studio/storyboard/model";
import {
  narrationInstructions,
  narrationPrompt,
  plannerInstructions,
  plannerPrompt,
  targetSceneCount,
} from "@/lib/studio/storyboard/prompts";

/**
 * Video storyboard of a lesson (server-only). Runs under the caller's Supabase session, so RLS
 * (owns_studio_project) is the access boundary; the project is also re-read explicitly.
 *
 *   generateStoryboard(lessonId)  planner picks scenes + visuals, writer rewrites the narration
 *   saveStoryboard(lessonId, sb)  instructor edits from the storyboard editor
 *
 * Every function returns { ok: true, ... } or { ok: false, reason }.
 */

const idSchema = z.string().uuid();
const isIcon = (name) => Object.hasOwn(icons, name);

/** Total budget of one generation (the page sets maxDuration = 300). */
const BUDGET_MS = 285_000;
const PLANNER_TIMEOUT_MS = 120_000;
const WRITER_MAX_TIMEOUT_MS = 100_000;
const WRITER_MIN_TIMEOUT_MS = 25_000;

export { ERROR_PREFIX };

const instructionSchema = z.string().trim().max(2000).optional().default("");

/** Load lesson + project for the current user, or a failure reason. */
async function loadLesson(lessonId) {
  if (!idSchema.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  const session = await studioSession();
  if (!session) return { ok: false, reason: "unauthenticated" };
  const lesson = await getStudioLesson(lessonId);
  if (!lesson) return { ok: false, reason: "not_found" };
  const project = await getStudioProject(lesson.projectId);
  if (!project) return { ok: false, reason: "not_found" };
  return { ok: true, lesson, project };
}

function errorText(error) {
  const kind = error instanceof StudioAIError ? error.kind : "unknown";
  const detail = error?.message ? `: ${String(error.message)}` : "";
  return `${ERROR_PREFIX}${kind}${detail}`.slice(0, 500);
}

/** Clear our own error only, never another feature's. */
function clearedError(lesson) {
  return lesson.error?.startsWith(ERROR_PREFIX) ? null : undefined;
}

/**
 * Pass B: rewrite every narration as spoken text. Returns the storyboard with polished narration
 * and re-estimated timing, or null if the writer failed (the caller keeps the planner's draft).
 */
async function polishNarration({ project, lesson, storyboard, timeoutMs }) {
  const ids = new Set(storyboard.scenes.map((s) => s.id));
  const { data } = await generateStructured({
    role: "writer",
    instructions: narrationInstructions({ language: project.language, level: project.level }),
    prompt: narrationPrompt({ project, lesson, storyboard }),
    schema: NarrationPassSchema.refine(
      (d) => storyboard.scenes.every((s) => d.scenes.some((x) => x.id === s.id)),
      { message: `return narration for every scene id: ${[...ids].join(", ")}` },
    ),
    timeoutMs,
    temperature: 0.5,
    maxOutputTokens: 12_000,
  });
  const byId = new Map(data.scenes.map((s) => [s.id, cleanNarration(s.narration)]));
  const scenes = storyboard.scenes.map((scene) => {
    const narration = byId.get(scene.id) || scene.narration;
    return {
      ...scene,
      narration,
      durationHintSec: estimateSeconds(narration, project.language),
    };
  });
  const parsed = CompleteStoryboardSchema.safeParse({ ...storyboard, scenes });
  return parsed.success ? parsed.data : null;
}

/**
 * Generate (or regenerate) the storyboard of one lesson. Needs the lesson's content.
 * @param {string} lessonId
 * @param {{ instruction?: string }} [options] optional instructor direction for this video
 * @returns {Promise<{ ok: true, lesson: object, polished: boolean }
 *   | { ok: false, reason: string, missing?: "content", busy?: true }>}
 */
export async function generateStoryboard(lessonId, { instruction } = {}) {
  const loaded = await loadLesson(lessonId);
  if (!loaded.ok) return loaded;
  const { lesson, project } = loaded;

  const direction = instructionSchema.safeParse(instruction);
  if (!direction.success) return { ok: false, reason: "invalid" };

  const content = LessonContentSchema.safeParse(lesson.content);
  if (!content.success || lesson.contentStatus === "generating") {
    return { ok: false, reason: "invalid", missing: "content" };
  }
  if (!hasOpenRouter()) return { ok: false, reason: "not_configured" };
  if (isGenerating(lesson)) return { ok: false, reason: "invalid", busy: true };

  const started = Date.now();
  const hadStoryboard = Boolean(lesson.storyboard);
  const marked = await updateStudioLesson(lesson.id, { storyboardStatus: "generating" });
  if (!marked.ok) return marked;

  const fail = async (reason, error) => {
    await updateStudioLesson(lesson.id, {
      // A failed regeneration keeps the previous storyboard usable.
      storyboardStatus: hadStoryboard ? "ready" : "failed",
      error: errorText(error),
    });
    return { ok: false, reason };
  };

  // Pass A — planner: scenes, visuals, motion, draft narration.
  let planned;
  try {
    const entry = syllabusEntry(project, lesson);
    const { data } = await generateStructured({
      role: "planner",
      instructions: plannerInstructions({ language: project.language, level: project.level }),
      prompt: plannerPrompt({
        project,
        lesson,
        entry,
        content: content.data,
        instruction: direction.data,
        targetScenes: targetSceneCount(content.data),
      }),
      // Repair what is mechanically fixable (ids, clipping, edges, icons) before validating, so
      // the retry inside generateStructured is spent on real problems only.
      schema: z.preprocess(
        (raw) =>
          normalizeStoryboard(raw, {
            language: project.language,
            isIcon,
            fallbackTitle: lesson.title,
            maxScenes: AI_MAX_SCENES,
          }),
        PlannedStoryboardSchema,
      ),
      timeoutMs: PLANNER_TIMEOUT_MS,
      temperature: 0.6,
      maxOutputTokens: 16_000,
    });
    planned = data;
  } catch (error) {
    return fail(error instanceof StudioAIError ? error.kind : "unknown", error);
  }

  // Pass B — writer: spoken narration. If it fails, the planner's cleaned draft is kept.
  let storyboard = planned;
  let polished = false;
  const remaining = BUDGET_MS - (Date.now() - started);
  if (remaining >= WRITER_MIN_TIMEOUT_MS) {
    try {
      const better = await polishNarration({
        project,
        lesson,
        storyboard: planned,
        timeoutMs: Math.min(WRITER_MAX_TIMEOUT_MS, remaining),
      });
      if (better) {
        storyboard = better;
        polished = true;
      }
    } catch (error) {
      if (!(error instanceof StudioAIError)) return fail("unknown", error);
    }
  }

  const saved = await updateStudioLesson(lesson.id, {
    storyboard,
    storyboardStatus: "ready",
    error: clearedError(lesson),
  });
  if (!saved.ok) return fail(saved.reason, new Error("save failed"));
  return { ok: true, lesson: saved.lesson, polished };
}

/**
 * Save an instructor-edited storyboard. Validated with StoryboardSchema plus per-type checks.
 * @returns {Promise<{ ok: true, lesson: object } | { ok: false, reason: string, issues?: object[] }>}
 */
export async function saveStoryboard(lessonId, storyboard) {
  const loaded = await loadLesson(lessonId);
  if (!loaded.ok) return loaded;
  const { lesson, project } = loaded;
  if (isGenerating(lesson)) return { ok: false, reason: "invalid", busy: true };

  const checked = validateStoryboard(storyboard, { language: project.language, isIcon });
  if (!checked.ok) return { ok: false, reason: "invalid", issues: checked.issues };

  const saved = await updateStudioLesson(lesson.id, {
    storyboard: checked.storyboard,
    storyboardStatus: "ready",
    error: clearedError(lesson),
  });
  if (!saved.ok) return saved;
  return { ok: true, lesson: saved.lesson };
}

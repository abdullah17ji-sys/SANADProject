import { z } from "zod";
import { LessonContentSchema, STAGES } from "@/lib/studio/schemas";
import { hasOpenRouter } from "@/lib/studio/config";
import { generateStructured } from "@/mastra/studio/generate-structured";
import {
  getStudioLesson,
  getStudioProject,
  studioSession,
  syllabusEntry,
  updateStudioLesson,
  updateStudioProject,
} from "@/repositories/studio-repository";
import {
  InstructionSchema,
  lessonInstructions,
  lessonNeighbours,
  lessonPrompt,
} from "@/lib/studio/lessons/prompt";
import { estimateReadingMinutes } from "@/lib/studio/lessons/status";

/**
 * Lesson content writer (AI Studio). Server-only: runs under the caller's Supabase session, so
 * RLS plus the explicit instructor filter in getStudioProject decide what the caller can touch.
 *
 * Every function returns { ok: true, ... } or { ok: false, reason } with reason one of
 * 'unauthenticated' | 'not_found' | 'invalid' | 'not_configured' | 'timeout' | 'unavailable' |
 * 'invalid_output' | 'forbidden' | 'unknown'.
 */

const IdSchema = z.string().uuid();

/** Two attempts of generateStructured must fit in the page's maxDuration (300s). */
export const LESSON_TIMEOUT_MS = 140_000;

const AI_REASONS = new Set(["not_configured", "timeout", "unavailable", "invalid_output"]);

/** Stages that come before "content" in the pipeline: generating a lesson moves the project on. */
const BEFORE_CONTENT = new Set(STAGES.slice(0, STAGES.indexOf("content")));

const errorText = (value) => String(value ?? "").slice(0, 500);

/**
 * Loads a lesson and its project for the current instructor, and checks the lesson is still in
 * the syllabus.
 * @returns {Promise<{ ok: true, lesson: object, project: object, entry: { module: object, lesson: object } } | { ok: false, reason: string }>}
 */
async function loadLesson(lessonId) {
  if (!IdSchema.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  const session = await studioSession();
  if (!session) return { ok: false, reason: "unauthenticated" };
  const lesson = await getStudioLesson(lessonId);
  if (!lesson) return { ok: false, reason: "not_found" };
  const project = await getStudioProject(lesson.projectId);
  if (!project) return { ok: false, reason: "not_found" };
  const entry = syllabusEntry(project, lesson);
  return { ok: true, lesson, project, entry };
}

/** Drops the model's guess and computes reading time from the text; trims stray whitespace. */
function finalizeContent(content, language) {
  const markdown = content.markdown.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const next = { ...content, markdown };
  next.readingMinutes = estimateReadingMinutes(next, language);
  return LessonContentSchema.parse(next);
}

async function advanceStage(project) {
  if (!BEFORE_CONTENT.has(project.stage)) return;
  // Best effort: the lesson is saved either way.
  await updateStudioProject(project.id, { stage: "content" }).catch(() => null);
}

/**
 * Writes (or rewrites) the full content of one lesson with the writer model.
 * content_status goes generating -> ready, or -> failed with `error`. When a rewrite of an
 * existing lesson fails, the previous content is kept and stays "ready" (the error is still
 * recorded), so a failed "make it simpler" never destroys a good lesson.
 *
 * @param {string} lessonId
 * @param {{ instruction?: string }} [options]
 * @returns {Promise<{ ok: true, lesson: object } | { ok: false, reason: string }>}
 */
export async function generateLessonContent(lessonId, { instruction } = {}) {
  const parsedInstruction = InstructionSchema.safeParse(instruction ?? "");
  if (!parsedInstruction.success) return { ok: false, reason: "invalid" };

  const loaded = await loadLesson(lessonId);
  if (!loaded.ok) return loaded;
  const { lesson, project, entry } = loaded;
  // No syllabus entry: the syllabus must exist and be synced before lessons can be written.
  if (!entry) return { ok: false, reason: "invalid" };
  if (!hasOpenRouter()) return { ok: false, reason: "not_configured" };

  const previous = LessonContentSchema.safeParse(lesson.content);
  const current = previous.success ? previous.data : null;
  const rewrite = Boolean(current && parsedInstruction.data);

  const started = await updateStudioLesson(lesson.id, { contentStatus: "generating", error: null });
  if (!started.ok) return started;

  const level = project.brief?.level || project.level;
  const language = project.language === "ar" ? "ar" : "en";
  let data;
  try {
    ({ data } = await generateStructured({
      role: "writer",
      instructions: lessonInstructions({
        language,
        level,
        kind: entry.lesson.kind,
        minutes: entry.lesson.durationMinutes,
        rewrite,
      }),
      prompt: lessonPrompt({
        project,
        module: entry.module,
        entry: entry.lesson,
        neighbours: lessonNeighbours(project.syllabus, lesson.lessonKey),
        instruction: parsedInstruction.data,
        current: rewrite ? current : null,
      }),
      schema: LessonContentSchema,
      timeoutMs: LESSON_TIMEOUT_MS,
      temperature: 0.6,
      maxOutputTokens: 16_000,
    }));
    data = finalizeContent(data, language);
  } catch (error) {
    const reason = AI_REASONS.has(error?.kind)
      ? error.kind
      : error instanceof z.ZodError
        ? "invalid_output"
        : "unknown";
    await updateStudioLesson(lesson.id, {
      contentStatus: current ? "ready" : "failed",
      error: errorText(`${reason}: ${error?.message ?? ""}`),
    });
    return { ok: false, reason };
  }

  const saved = await updateStudioLesson(lesson.id, {
    content: data,
    contentStatus: "ready",
    error: null,
  });
  if (!saved.ok) {
    await updateStudioLesson(lesson.id, {
      contentStatus: current ? "ready" : "failed",
      error: errorText(`save failed: ${saved.reason}`),
    });
    return saved;
  }
  await advanceStage(project);
  return { ok: true, lesson: saved.lesson };
}

/**
 * Saves instructor-edited content of a lesson (validated with LessonContentSchema).
 * @param {string} lessonId
 * @param {unknown} content
 * @returns {Promise<{ ok: true, lesson: object } | { ok: false, reason: string, issues?: Array<{ path: string, message: string }> }>}
 */
export async function saveLessonContent(lessonId, content) {
  const parsed = LessonContentSchema.safeParse(content);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid",
      issues: parsed.error.issues.slice(0, 20).map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }
  const loaded = await loadLesson(lessonId);
  if (!loaded.ok) return loaded;
  const saved = await updateStudioLesson(loaded.lesson.id, {
    content: { ...parsed.data, markdown: parsed.data.markdown.replace(/\r\n?/g, "\n") },
    contentStatus: "ready",
    error: null,
  });
  if (!saved.ok) return saved;
  await advanceStage(loaded.project);
  return { ok: true, lesson: saved.lesson };
}

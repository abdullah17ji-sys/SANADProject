import { z } from "zod";
import { BriefSchema, KeySchema, SyllabusSchema } from "@/lib/studio/schemas";
import { hasOpenRouter } from "@/lib/studio/config";
import {
  getStudioProject,
  studioSession,
  syncStudioLessons,
  updateStudioProject,
} from "@/repositories/studio-repository";
import { assignIds, stageAfterSyllabus } from "@/lib/studio/syllabus/outline";
import { runSyllabusWorkflow } from "@/mastra/studio/syllabus/workflow";
import { generateSyllabusModule } from "@/mastra/studio/syllabus/module";

/**
 * Syllabus designer service. Server-only; runs under the caller's Supabase session (RLS +
 * instructor filter in the repository), so it is safe to call from Server Actions and from
 * the pipeline orchestrator. Every function returns { ok: true, ... } or { ok: false, reason }.
 */

/** Total budget of one generation (the page sets maxDuration = 300 s). */
const WORKFLOW_BUDGET_MS = 280_000;

const FeedbackSchema = z.string().trim().max(2000);
const InstructionSchema = z.string().trim().max(1000);
const MODEL_REASONS = new Set(["not_configured", "timeout", "unavailable", "invalid_output"]);

const REASONS = new Set([
  "unauthenticated",
  "not_found",
  "invalid",
  "not_configured",
  "timeout",
  "unavailable",
  "invalid_output",
  "forbidden",
  "unknown",
]);

const fail = (reason, extra = {}) => ({
  ok: false,
  reason: REASONS.has(reason) ? reason : "unknown",
  ...extra,
});

/** Session + owned project, or a failure. */
async function loadProject(projectId) {
  if (!z.string().uuid().safeParse(projectId).success) return { failure: fail("not_found") };
  const session = await studioSession();
  if (!session) return { failure: fail("unauthenticated") };
  const project = await getStudioProject(projectId);
  if (!project) return { failure: fail("not_found") };
  return { project };
}

/** The workflow/module input built from a project; null if the project has no valid brief. */
export function courseContext(project) {
  const brief = BriefSchema.safeParse(project?.brief);
  if (!brief.success) return null;
  const hours = brief.data.estimatedHours;
  return {
    language: project.language === "en" ? "en" : "ar",
    level: brief.data.level ?? project.level ?? "beginner",
    idea: project.idea ?? "",
    audience: project.audience ?? "",
    brief: brief.data,
    targetMinutes: Math.min(6000, Math.max(30, Math.round(hours * 60))),
  };
}

/** Save a syllabus, move the stage forward if needed, and sync the lesson rows. */
async function persist(project, syllabus) {
  const stage = stageAfterSyllabus(project.stage);
  const saved = await updateStudioProject(project.id, {
    syllabus,
    ...(stage && { stage }),
  });
  if (!saved.ok) return fail(saved.reason);
  const synced = await syncStudioLessons(project.id, syllabus);
  if (!synced.ok) return fail(synced.reason);
  return { ok: true, project: saved.project, lessonCount: synced.count };
}

/**
 * Generate (or regenerate) the whole syllabus with the draft -> critique -> refine workflow,
 * save it, sync studio_lessons and move the project to the "syllabus" stage (never backwards).
 * Lessons whose title is unchanged keep their id and therefore their generated content.
 *
 * @param {string} projectId
 * @param {{ feedback?: string }} [options]  instructor feedback fed into the draft
 * @returns {Promise<{ ok: true, syllabus: object, project: object, critique: object | null,
 *   phases: object } | { ok: false, reason: string }>}
 */
export async function generateSyllabus(projectId, { feedback } = {}) {
  const fb = FeedbackSchema.safeParse(feedback ?? "");
  if (!fb.success) return fail("invalid");
  const { project, failure } = await loadProject(projectId);
  if (failure) return failure;
  const context = courseContext(project);
  if (!context) return fail("invalid", { detail: "brief_missing" });
  if (!hasOpenRouter()) return fail("not_configured");

  const previous = SyllabusSchema.safeParse(project.syllabus);
  const result = await runSyllabusWorkflow({
    ...context,
    feedback: fb.data,
    previous: previous.success ? previous.data : null,
    deadline: Date.now() + WORKFLOW_BUDGET_MS,
  });
  if (!result.ok) return fail(MODEL_REASONS.has(result.reason) ? result.reason : "unknown");

  // Final id reconciliation against what is saved, then the contract check.
  const reconciled = assignIds(result.syllabus, {
    previous: previous.success ? previous.data : null,
  });
  const syllabus = SyllabusSchema.safeParse(reconciled);
  if (!syllabus.success) return fail("invalid_output");

  const saved = await persist(project, syllabus.data);
  if (!saved.ok) return saved;
  return {
    ok: true,
    syllabus: syllabus.data,
    project: saved.project,
    critique: result.critique,
    phases: result.phases,
  };
}

/**
 * Regenerate ONE module of a syllabus draft with an instruction. Does not save: the editor
 * shows the new module for review and the instructor saves with saveSyllabus.
 *
 * @param {string} projectId
 * @param {{ syllabus: object, moduleId: string, instruction?: string }} input
 * @returns {Promise<{ ok: true, module: object } | { ok: false, reason: string }>}
 */
export async function regenerateSyllabusModule(projectId, { syllabus, moduleId, instruction } = {}) {
  const draft = SyllabusSchema.safeParse(syllabus);
  const key = KeySchema.safeParse(moduleId);
  const text = InstructionSchema.safeParse(instruction ?? "");
  if (!draft.success || !key.success || !text.success) return fail("invalid");
  const index = draft.data.modules.findIndex((m) => m.id === key.data);
  if (index < 0) return fail("invalid");

  const { project, failure } = await loadProject(projectId);
  if (failure) return failure;
  const context = courseContext(project);
  if (!context) return fail("invalid", { detail: "brief_missing" });
  if (!hasOpenRouter()) return fail("not_configured");

  try {
    const { module } = await generateSyllabusModule(context, draft.data, index, text.data);
    return { ok: true, module };
  } catch (error) {
    return fail(MODEL_REASONS.has(error?.kind) ? error.kind : "unknown");
  }
}

/**
 * Save an instructor-edited syllabus: validate with SyllabusSchema, repair invalid/duplicate
 * ids (valid ids are kept so content stays attached), save, sync studio_lessons (lessons
 * removed from the syllabus lose their rows) and move the stage forward if needed.
 *
 * @param {string} projectId
 * @param {unknown} input
 * @returns {Promise<{ ok: true, syllabus: object, project: object, lessonCount: number } | { ok: false, reason: string }>}
 */
export async function saveSyllabus(projectId, input) {
  const parsed = SyllabusSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { project, failure } = await loadProject(projectId);
  if (failure) return failure;
  if (!courseContext(project)) return fail("invalid", { detail: "brief_missing" });

  const fixed = SyllabusSchema.safeParse(assignIds(parsed.data));
  if (!fixed.success) return fail("invalid");
  const saved = await persist(project, fixed.data);
  if (!saved.ok) return saved;
  return { ok: true, syllabus: fixed.data, project: saved.project, lessonCount: saved.lessonCount };
}

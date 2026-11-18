import { z } from "zod";
import { hasOpenRouter } from "@/lib/studio/config";
import { BriefSchema } from "@/lib/studio/schemas";
import { generateStructured } from "@/mastra/studio/generate-structured";
import { getStudioProject, studioSession, updateStudioProject } from "@/repositories/studio-repository";
import { getProjectIntake } from "@/lib/studio/brief/projects";
import { advanceStage, INSTRUCTION_MAX, knownReason, parseBrief } from "@/lib/studio/brief/logic";
import { briefInstructions, briefPrompt } from "@/lib/studio/brief/prompt";

/**
 * Brief feature service (server-only). Contract shared with the other Studio features and the
 * pipeline orchestrator: plain async functions returning { ok: true, ... } | { ok: false, reason }.
 * Runs under the caller's Supabase session.
 */

const idSchema = z.string().uuid();
const AI_KINDS = new Set(["not_configured", "timeout", "unavailable", "invalid_output"]);
const BRIEF_TIMEOUT_MS = 150_000;

/** Load the caller's project, telling "signed out" apart from "missing / not yours". */
async function loadProject(projectId) {
  if (!idSchema.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const project = await getStudioProject(projectId);
  if (!project) return { ok: false, reason: "not_found" };
  return { ok: true, project };
}

/**
 * Generate (or regenerate) the course brief of a project with the planner model.
 * Saves the brief, sets the project title from it when the title is still empty, and moves
 * the stage to "brief" (never backwards: a project that already has a syllabus keeps its stage).
 *
 * @param {string} projectId
 * @param {{ instruction?: string }} [options] Free-text change request ("make it shorter").
 *   When given and a brief exists, the current brief is revised rather than replaced.
 * @returns {Promise<{ ok: true, brief: z.infer<typeof BriefSchema>, project: object, model?: string }
 *   | { ok: false, reason: string }>}
 */
export async function generateBrief(projectId, { instruction } = {}) {
  const note = typeof instruction === "string" ? instruction.trim() : "";
  if (note.length > INSTRUCTION_MAX) return { ok: false, reason: "invalid" };

  const loaded = await loadProject(projectId);
  if (!loaded.ok) return loaded;
  const { project } = loaded;
  if (!project.idea?.trim()) return { ok: false, reason: "invalid" };
  if (!hasOpenRouter()) return { ok: false, reason: "not_configured" };

  const { targetHours } = await getProjectIntake(projectId);
  const previousBrief = note && project.brief ? BriefSchema.safeParse(project.brief) : null;

  let generated;
  try {
    generated = await generateStructured({
      role: "planner",
      instructions: briefInstructions(project),
      prompt: briefPrompt(project, {
        targetHours,
        instruction: note,
        previousBrief: previousBrief?.success ? previousBrief.data : null,
      }),
      // The model sees BriefSchema's JSON Schema; parseBrief() then tidies the result
      // (duplicates, "#tags", the title repeated in titleOptions, half-hour rounding).
      schema: BriefSchema,
      timeoutMs: BRIEF_TIMEOUT_MS,
      temperature: 0.7,
      maxOutputTokens: 6000,
    });
  } catch (error) {
    if (AI_KINDS.has(error?.kind)) return { ok: false, reason: error.kind };
    console.error("[studio/brief] generation failed", error);
    return { ok: false, reason: "unavailable" };
  }

  const checked = parseBrief(generated.data);
  if (!checked.success) return { ok: false, reason: "invalid_output" };
  const brief = checked.data;

  const saved = await updateStudioProject(projectId, {
    brief,
    ...(!project.title?.trim() && { title: brief.title }),
    stage: advanceStage(project.stage, "brief"),
  });
  if (!saved.ok) return { ok: false, reason: knownReason(saved.reason) };
  return { ok: true, brief, project: saved.project, model: generated.model };
}

/**
 * Save a brief edited by the instructor. The brief title becomes the project title (the
 * instructor picked it), and the stage moves to "brief" if the project was still an idea.
 * @returns {Promise<{ ok: true, brief: object, project: object } | { ok: false, reason: string, error?: z.ZodError }>}
 */
export async function saveBrief(projectId, input) {
  const checked = parseBrief(input);
  if (!checked.success) return { ok: false, reason: "invalid", error: checked.error };

  const loaded = await loadProject(projectId);
  if (!loaded.ok) return loaded;
  const brief = checked.data;

  const saved = await updateStudioProject(projectId, {
    brief,
    title: brief.title,
    stage: advanceStage(loaded.project.stage, "brief"),
  });
  if (!saved.ok) return { ok: false, reason: knownReason(saved.reason) };
  return { ok: true, brief, project: saved.project };
}

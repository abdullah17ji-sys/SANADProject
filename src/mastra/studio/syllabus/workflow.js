import { z } from "zod";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { generateStructured } from "@/mastra/studio/generate-structured";
import { SyllabusSchema, LEVELS, LANGUAGES } from "@/lib/studio/schemas";
import { generatedSyllabusSchema } from "@/lib/studio/syllabus/outline";
import {
  critiqueInstructions,
  critiquePrompt,
  draftInstructions,
  draftPrompt,
  refineInstructions,
  refinePrompt,
  syllabusFacts,
} from "@/mastra/studio/syllabus/prompts";

/**
 * Syllabus designer: a three-step Mastra workflow. Server-only.
 *
 *   draft (planner) -> critique (writer) -> refine (planner)
 *
 * Only the draft is required. The critique and the refinement improve it when they succeed;
 * if either fails (timeout, invalid JSON, provider down) or the time budget runs out, the best
 * syllabus so far is returned, with `phases` saying what happened.
 */

/** What the critic returns. Lenient: enums fall back instead of failing the whole review. */
export const CritiqueSchema = z.object({
  verdict: z.enum(["approve", "revise"]).catch("revise"),
  coverage: z
    .array(
      z.object({
        outcome: z.string().max(400),
        status: z.enum(["covered", "partial", "missing"]).catch("partial"),
        lessonIds: z.array(z.string().max(64)).max(20).default([]),
      }),
    )
    .max(20)
    .default([]),
  issues: z
    .array(
      z.object({
        severity: z.enum(["high", "medium", "low"]).catch("medium"),
        category: z.string().max(40).default("other"),
        where: z.string().max(120).default(""),
        problem: z.string().min(1).max(800),
        fix: z.string().max(800).default(""),
      }),
    )
    .max(30)
    .default([]),
  strengths: z.array(z.string().max(400)).max(10).default([]),
});

/** Whether a critique asks for changes worth a refinement call. */
export function needsRefinement(critique) {
  if (!critique) return false;
  if (critique.issues.some((i) => i.severity === "high" || i.severity === "medium")) return true;
  if (critique.coverage.some((c) => c.status !== "covered")) return true;
  return critique.verdict === "revise" && critique.issues.length > 0;
}

const PHASE_STATUS = z.enum(["done", "skipped", "failed"]);

export const SyllabusWorkflowInput = z.object({
  language: z.enum(LANGUAGES),
  level: z.enum(LEVELS),
  idea: z.string().default(""),
  audience: z.string().default(""),
  brief: z.any(),
  targetMinutes: z.number().int().min(30).max(6000),
  feedback: z.string().default(""),
  /** Current syllabus, if any: ids of unchanged lessons are carried over. */
  previous: z.any().nullable().default(null),
  /** Epoch ms after which optional phases are skipped. */
  deadline: z.number(),
});

const DraftOutput = z.object({
  draft: SyllabusSchema,
  models: z.array(z.string()),
});

const CritiqueOutput = DraftOutput.extend({
  critique: CritiqueSchema.nullable(),
  critiquePhase: PHASE_STATUS,
  critiqueError: z.string().optional(),
});

export const SyllabusWorkflowOutput = z.object({
  syllabus: SyllabusSchema,
  critique: CritiqueSchema.nullable(),
  models: z.array(z.string()),
  phases: z.object({ draft: PHASE_STATUS, critique: PHASE_STATUS, refine: PHASE_STATUS }),
  errors: z.record(z.string(), z.string()).default({}),
});

const PHASE_TIMEOUT = { draft: 120_000, critique: 75_000, refine: 120_000 };
/** Below this much time left an optional phase is not started. */
const MIN_PHASE_MS = 25_000;
/** Kept free at the end for saving to the database. */
const SAVE_RESERVE_MS = 8_000;

export function phaseTimeout(deadline, cap, now = Date.now()) {
  return Math.max(0, Math.min(cap, deadline - now - SAVE_RESERVE_MS));
}

const draftStep = createStep({
  id: "draft",
  description: "Planner drafts the syllabus from the brief, idea, level and target hours.",
  inputSchema: SyllabusWorkflowInput,
  outputSchema: DraftOutput,
  execute: async ({ inputData }) => {
    const timeoutMs = Math.max(MIN_PHASE_MS, phaseTimeout(inputData.deadline, PHASE_TIMEOUT.draft));
    const { data, model } = await generateStructured({
      role: "planner",
      instructions: draftInstructions(inputData),
      prompt: draftPrompt(inputData),
      schema: generatedSyllabusSchema({ previous: inputData.previous }),
      timeoutMs,
      temperature: 0.6,
    });
    return { draft: data, models: [model] };
  },
});

const critiqueStep = createStep({
  id: "critique",
  description:
    "Writer reviews coverage of every outcome, progression, prerequisites, durations and total time.",
  inputSchema: DraftOutput,
  outputSchema: CritiqueOutput,
  execute: async ({ inputData, getInitData }) => {
    const init = getInitData();
    const timeoutMs = phaseTimeout(init.deadline, PHASE_TIMEOUT.critique);
    if (timeoutMs < MIN_PHASE_MS) {
      return { ...inputData, critique: null, critiquePhase: "skipped", critiqueError: "timeout" };
    }
    try {
      const { data, model } = await generateStructured({
        role: "writer",
        instructions: critiqueInstructions(init),
        prompt: critiquePrompt(init, inputData.draft, syllabusFacts(inputData.draft, init.targetMinutes)),
        schema: CritiqueSchema,
        timeoutMs,
        temperature: 0.3,
        maxOutputTokens: 6_000,
      });
      return {
        ...inputData,
        models: [...inputData.models, model],
        critique: data,
        critiquePhase: "done",
      };
    } catch (error) {
      return {
        ...inputData,
        critique: null,
        critiquePhase: "failed",
        critiqueError: error?.kind ?? "unknown",
      };
    }
  },
});

const refineStep = createStep({
  id: "refine",
  description: "Planner applies the critique and returns the final syllabus.",
  inputSchema: CritiqueOutput,
  outputSchema: SyllabusWorkflowOutput,
  execute: async ({ inputData, getInitData }) => {
    const init = getInitData();
    const { draft, critique, models, critiquePhase } = inputData;
    const errors = inputData.critiqueError ? { critique: inputData.critiqueError } : {};
    const base = { critique, models, errors };
    const phases = { draft: "done", critique: critiquePhase };

    if (!needsRefinement(critique)) {
      return { ...base, syllabus: draft, phases: { ...phases, refine: "skipped" } };
    }
    const timeoutMs = phaseTimeout(init.deadline, PHASE_TIMEOUT.refine);
    if (timeoutMs < MIN_PHASE_MS) {
      return {
        ...base,
        errors: { ...errors, refine: "timeout" },
        syllabus: draft,
        phases: { ...phases, refine: "skipped" },
      };
    }
    try {
      const { data, model } = await generateStructured({
        role: "planner",
        instructions: refineInstructions(init),
        prompt: refinePrompt(init, draft, critique, syllabusFacts(draft, init.targetMinutes)),
        // Ids are reconciled against the draft (the refiner was told to keep them) and then
        // against the saved syllabus in the service.
        schema: generatedSyllabusSchema({ previous: draft }),
        timeoutMs,
        temperature: 0.4,
      });
      return {
        ...base,
        models: [...models, model],
        syllabus: data,
        phases: { ...phases, refine: "done" },
      };
    } catch (error) {
      return {
        ...base,
        errors: { ...errors, refine: error?.kind ?? "unknown" },
        syllabus: draft,
        phases: { ...phases, refine: "failed" },
      };
    }
  },
});

export const syllabusWorkflow = createWorkflow({
  id: "studio-syllabus",
  description: "AI Studio syllabus designer: draft -> critique -> refine.",
  inputSchema: SyllabusWorkflowInput,
  outputSchema: SyllabusWorkflowOutput,
})
  .then(draftStep)
  .then(critiqueStep)
  .then(refineStep)
  .commit();

/** Error kinds generateStructured throws; anything else is "unknown". */
const KNOWN_KINDS = new Set(["not_configured", "timeout", "unavailable", "invalid_output"]);

/**
 * Run the workflow once.
 * @param {z.input<typeof SyllabusWorkflowInput>} input
 * @returns {Promise<{ ok: true } & z.infer<typeof SyllabusWorkflowOutput> | { ok: false, reason: string, detail?: string }>}
 */
export async function runSyllabusWorkflow(input) {
  let result;
  try {
    const run = await syllabusWorkflow.createRun();
    result = await run.start({ inputData: input });
  } catch (error) {
    const kind = error?.kind;
    return { ok: false, reason: KNOWN_KINDS.has(kind) ? kind : "unknown", detail: String(error?.message ?? "") };
  }
  if (result?.status !== "success") {
    const kind = result?.error?.kind;
    return {
      ok: false,
      reason: KNOWN_KINDS.has(kind) ? kind : "unknown",
      detail: String(result?.error?.message ?? result?.status ?? "").slice(0, 300),
    };
  }
  const parsed = SyllabusWorkflowOutput.safeParse(result.result);
  if (!parsed.success) return { ok: false, reason: "invalid_output" };
  return { ok: true, ...parsed.data };
}

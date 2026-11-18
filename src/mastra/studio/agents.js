import { Agent } from "@mastra/core/agent";
import { getStudioConfig } from "@/lib/studio/config";
import { noRetries } from "@/mastra/model";

/**
 * The two base Mastra agents of AI Studio. Feature code passes its own task instructions per
 * call (see generateStructured), so these defaults only set the persona and the model.
 *
 *   studioPlanner -> STUDIO_PLANNER_MODELS[0] (DeepSeek v4.1 by default): reasoning & structure
 *   studioWriter  -> STUDIO_WRITER_MODELS[0]  (gpt-oss-120b by default): long-form writing
 *
 * Feature-specific agents (e.g. the copilot with tools) may be created in their own files with
 * `studioModel(role)` as their model.
 */

/** Mastra model config for a role ("planner" | "writer"). */
export function studioModel(role, config = getStudioConfig()) {
  const models = role === "writer" ? config.STUDIO_WRITER_MODELS : config.STUDIO_PLANNER_MODELS;
  const [model] = models;
  if (!model || !config.OPENROUTER_API_KEY) return null;
  return {
    id: `openrouter/${model}`,
    apiKey: config.OPENROUTER_API_KEY,
    headers: { "X-Title": "SANAD AI Studio" },
    ...(config.OPENROUTER_BASE_URL !== "https://openrouter.ai/api/v1" && {
      url: config.OPENROUTER_BASE_URL,
    }),
  };
}

/** The whole fallback list of a role, for providerOptions.openrouter.models. */
export function studioModelList(role, config = getStudioConfig()) {
  return role === "writer" ? config.STUDIO_WRITER_MODELS : config.STUDIO_PLANNER_MODELS;
}

const PERSONA =
  "You are part of SANAD AI Studio, helping instructors build excellent online courses. " +
  "You are an expert instructional designer. Write in the course language you are given " +
  "(Arabic: clear Modern Standard Arabic; English: plain, friendly English). " +
  "Follow the task instructions exactly.";

export const studioPlanner = new Agent({
  id: "studio-planner",
  name: "Studio planner",
  description: "Plans courses: briefs, syllabi, storyboards (DeepSeek v4.1).",
  instructions: PERSONA,
  model: () => studioModel("planner"),
  ...noRetries,
});

export const studioWriter = new Agent({
  id: "studio-writer",
  name: "Studio writer",
  description: "Writes long-form lesson content, quizzes and narration (gpt-oss-120b).",
  instructions: PERSONA,
  model: () => studioModel("writer"),
  ...noRetries,
});

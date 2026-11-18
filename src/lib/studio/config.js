import { z } from "zod";

/**
 * AI Studio configuration. Server-only. Parsed lazily so a missing key only disables the
 * feature that needs it (e.g. no OpenRouter key -> generation is unavailable).
 *
 * Two model roles, both on OpenRouter (comma-separated lists = OpenRouter fallbacks):
 *   STUDIO_PLANNER_MODELS  reasoning/planning: briefs, syllabi, storyboards, copilot
 *   STUDIO_WRITER_MODELS   long-form writing: lesson content, quizzes, narration polish
 */
if (typeof window !== "undefined") {
  throw new Error("lib/studio/config.js was imported in the browser — never do this.");
}

const list = (fallback) =>
  z
    .string()
    .default(fallback)
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean));

const schema = z.object({
  OPENROUTER_API_KEY: z.string().default(""),
  OPENROUTER_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
  STUDIO_PLANNER_MODELS: list("deepseek/deepseek-v4.1-flash,openai/gpt-oss-120b"),
  STUDIO_WRITER_MODELS: list("openai/gpt-oss-120b,deepseek/deepseek-v4.1-flash"),
});

let cached = null;

/** @returns {z.infer<typeof schema>} */
export function getStudioConfig() {
  if (cached) return cached;
  cached = schema.parse(process.env);
  return cached;
}

/** Test hook. */
export function resetStudioConfig() {
  cached = null;
}

export function hasOpenRouter(config = getStudioConfig()) {
  return Boolean(config.OPENROUTER_API_KEY);
}

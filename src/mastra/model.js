import { StreamErrorRetryProcessor } from "@mastra/core/processors";

/**
 * How every SANAD agent reaches its model: the first AI_CHAT_MODEL (e.g.
 * deepseek/deepseek-v4.1-flash) through Mastra's built-in OpenRouter provider. The rest of
 * the list goes to OpenRouter as fallbacks with each call (openRouterOptions).
 */

const DEFAULT_OPENROUTER_URL = "https://openrouter.ai/api/v1";

/** "main, backup" -> ["main", "backup"]. */
export function modelList(config) {
  return String(config?.AI_CHAT_MODEL ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

/** @param {ReturnType<typeof import("@/lib/ai/config").getAiConfig>} config */
export function openRouterModel(config) {
  const [model] = modelList(config);
  if (!model) return null;
  return {
    id: `openrouter/${model}`,
    apiKey: config.OPENROUTER_API_KEY,
    headers: { "X-Title": "SANAD" },
    ...(config.OPENROUTER_BASE_URL &&
      config.OPENROUTER_BASE_URL !== DEFAULT_OPENROUTER_URL && { url: config.OPENROUTER_BASE_URL }),
  };
}

/**
 * Provider options for one call: the fallback list, short hidden reasoning, token usage.
 * @param {string[]} models
 */
export function openRouterOptions(models, { reasoning = true } = {}) {
  return {
    openrouter: {
      ...(models.length > 1 && { models }),
      ...(reasoning && { reasoning: { effort: "low", exclude: true } }),
      usage: { include: true },
    },
  };
}

/**
 * No client retries (Mastra's default resends a failed call twice, 3 s apart): a slow answer
 * is worse than an error, and OpenRouter already falls back down AI_CHAT_MODEL. Mastra's other
 * default error repairs stay in place.
 */
export const noRetries = {
  maxRetries: 0,
  errorProcessors: [new StreamErrorRetryProcessor({ maxRetries: 0 })],
};

/** A failed agent call, classified. Callers map it to their own error type. */
export function failureKind(error, timeoutSignal) {
  if (timeoutSignal?.aborted) return "timeout";
  // The provider wraps the fetch error; look down the cause chain.
  for (let e = error, depth = 0; e && depth < 5; e = e.cause, depth++) {
    if (e.name === "TimeoutError") return "timeout";
  }
  return "unavailable";
}

export function errorDetail(error) {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.slice(0, 300);
}

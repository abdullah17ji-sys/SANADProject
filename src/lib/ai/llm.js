import { getAiConfig } from "@/lib/ai/config";

if (typeof window !== "undefined") {
  throw new Error("lib/ai/llm.js was imported in the browser — never do this.");
}

export class LlmError extends Error {
  /** @param {"not_configured" | "request_failed" | "invalid_output"} reason */
  constructor(reason, message) {
    super(message ?? `LLM call failed: ${reason}`);
    this.name = "LlmError";
    this.reason = reason;
  }
}

/** Pulls the JSON object out of a reply that may be wrapped in prose or a code fence. */
export function extractJson(content) {
  const text = String(content ?? "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * One chat completion that must return JSON matching a zod schema. Retries once when the
 * reply is not valid JSON for the schema.
 * @template T
 * @param {{ system: string, user: string, schema: import("zod").ZodType<T>, temperature?: number,
 *   attempts?: number, fetchImpl?: typeof fetch }} options
 * @returns {Promise<T>}
 */
export async function chatJson({
  system,
  user,
  schema,
  temperature = 0.4,
  attempts = 2,
  fetchImpl = fetch,
}) {
  const config = getAiConfig();
  // A comma-separated AI_CHAT_MODEL is sent to OpenRouter as a fallback list.
  const models = String(config.AI_CHAT_MODEL ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  if (!models.length)
    throw new LlmError("not_configured", "AI_CHAT_MODEL is not set");

  for (let attempt = 1; attempt <= attempts; attempt++) {
    let response;
    try {
      response = await fetchImpl(
        `${config.OPENROUTER_BASE_URL}/chat/completions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: models[0],
            ...(models.length > 1 && { models }),
            temperature,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          }),
          signal: AbortSignal.timeout(90_000),
        },
      );
    } catch (error) {
      throw new LlmError("request_failed", String(error?.message ?? error));
    }
    if (!response.ok) {
      throw new LlmError(
        "request_failed",
        `OpenRouter responded ${response.status}`,
      );
    }

    const body = await response.json().catch(() => null);
    const parsed = schema.safeParse(
      extractJson(body?.choices?.[0]?.message?.content),
    );
    if (parsed.success) return parsed.data;
  }
  throw new LlmError(
    "invalid_output",
    "The model did not return the expected JSON",
  );
}

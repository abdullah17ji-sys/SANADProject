import { AgentCallError, generateText } from "@/mastra/generate-text";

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
 * One reply from the Mastra study-content agent that must be JSON matching a zod schema
 * (quizzes, quiz feedback, flashcards, study plans). Asks again once when the reply is not
 * valid JSON for the schema.
 * @template T
 * @param {{ system: string, user: string, schema: import("zod").ZodType<T>, temperature?: number,
 *   attempts?: number }} options
 * @returns {Promise<T>}
 */
export async function chatJson({ system, user, schema, temperature = 0.4, attempts = 2 }) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let reply;
    try {
      reply = await generateText({
        instructions: system,
        prompt: user,
        temperature,
        timeoutMs: 90_000,
      });
    } catch (error) {
      throw new LlmError(
        error instanceof AgentCallError && error.kind === "not_configured"
          ? "not_configured"
          : "request_failed",
        String(error?.message ?? error),
      );
    }
    const parsed = schema.safeParse(extractJson(reply.text));
    if (parsed.success) return parsed.data;
  }
  throw new LlmError(
    "invalid_output",
    "The model did not return the expected JSON",
  );
}

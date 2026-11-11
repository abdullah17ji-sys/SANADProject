import { getAiConfig } from "@/lib/ai/config";

/**
 * Streaming chat completion through OpenRouter (the AI gateway of the architecture, §4.1).
 * Server-only. Yields { type: "delta", text } while the answer arrives, then one
 * { type: "done", model, promptTokens, completionTokens }.
 */

if (typeof window !== "undefined") {
  throw new Error(
    "lib/ai/chat-stream.js was imported in the browser — never do this.",
  );
}

export class StreamError extends Error {
  /** @param {"not_configured" | "model_unavailable" | "model_timeout" | "empty_answer"} code */
  constructor(code, detail = code) {
    super(detail);
    this.name = "StreamError";
    this.code = code;
  }
}

/** "main, backup" -> ["main", "backup"]: OpenRouter falls back down the list. */
export function modelList(config) {
  return String(config.AI_CHAT_MODEL ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

/**
 * Parses an SSE byte stream into JSON events. Ignores comments (": OPENROUTER PROCESSING")
 * and the final "[DONE]".
 * @param {ReadableStream<Uint8Array>} body
 */
export async function* readSse(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline;
    while ((newline = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        yield JSON.parse(data);
      } catch {
        // A partial or malformed event: skip it rather than fail the answer.
      }
    }
  }
}

/**
 * @param {{ messages: { role: string, content: string }[], temperature?: number,
 *   maxTokens?: number, timeoutMs?: number, signal?: AbortSignal,
 *   config?: ReturnType<typeof getAiConfig>, fetchImpl?: typeof fetch }} options
 */
export async function* streamChat({
  messages,
  temperature = 0.2,
  maxTokens = 1200,
  timeoutMs = 45_000,
  signal,
  config = getAiConfig(),
  fetchImpl = fetch,
}) {
  const models = modelList(config);
  if (!models.length) throw new StreamError("not_configured");

  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  let response;
  try {
    response = await fetchImpl(`${config.OPENROUTER_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "X-Title": "SANAD",
      },
      body: JSON.stringify({
        model: models[0],
        ...(models.length > 1 && { models }),
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: true,
        usage: { include: true },
        reasoning: { effort: "low", exclude: true },
      }),
      signal: combined,
    });
  } catch (error) {
    throw toStreamError(error, "network");
  }
  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => "");
    throw new StreamError(
      "model_unavailable",
      `chat failed (${response.status}): ${detail.slice(0, 300)}`,
    );
  }

  let model = models[0];
  let promptTokens = null;
  let completionTokens = null;
  let produced = false;
  try {
    for await (const event of readSse(response.body)) {
      if (event.error) {
        throw new StreamError(
          "model_unavailable",
          `upstream error: ${String(event.error.message ?? "").slice(0, 300)}`,
        );
      }
      if (typeof event.model === "string") model = event.model;
      const text = event.choices?.[0]?.delta?.content;
      if (typeof text === "string" && text) {
        produced = true;
        yield { type: "delta", text };
      }
      if (event.usage) {
        promptTokens = event.usage.prompt_tokens ?? promptTokens;
        completionTokens = event.usage.completion_tokens ?? completionTokens;
      }
    }
  } catch (error) {
    if (error instanceof StreamError) throw error;
    throw toStreamError(error, "stream");
  }
  if (!produced) throw new StreamError("empty_answer");
  yield { type: "done", model, promptTokens, completionTokens };
}

function toStreamError(error, where) {
  return error?.name === "TimeoutError"
    ? new StreamError("model_timeout", `${where}: timed out`)
    : new StreamError(
        "model_unavailable",
        `${where}: ${error?.name}: ${error?.message}`,
      );
}

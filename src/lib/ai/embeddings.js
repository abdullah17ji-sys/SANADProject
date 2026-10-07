import { getAiConfig } from "@/lib/ai/config";

/**
 * Embeddings behind a small interface, so the provider (OpenRouter today, a direct
 * provider tomorrow) can change without touching ingestion or retrieval.
 *
 * @typedef {Object} EmbeddingProvider
 * @property {string} model        stored on every chunk row (course_chunks.embedding_model)
 * @property {number} dimensions   must equal the halfvec(N) column dimension
 * @property {(texts: string[], onBatch?: (done: number) => void) => Promise<number[][]>} embedDocuments
 * @property {(text: string) => Promise<number[]>} embedQuery
 */

if (typeof window !== "undefined") {
  throw new Error(
    "lib/ai/embeddings.js was imported in the browser — never do this.",
  );
}

export class EmbeddingError extends Error {
  /** @param {string} message @param {{ status?: number, retryable?: boolean }} [info] */
  constructor(message, { status, retryable = false } = {}) {
    super(message);
    this.name = "EmbeddingError";
    this.status = status;
    this.retryable = retryable;
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Exponential backoff with jitter; honours Retry-After (seconds) when the API sends it. */
export function backoffDelay(attempt, retryAfterHeader, baseMs = 500) {
  const retryAfter = Number(retryAfterHeader);
  if (Number.isFinite(retryAfter) && retryAfter > 0)
    return Math.min(retryAfter * 1000, 60_000);
  return (
    Math.min(baseMs * 2 ** attempt, 20_000) + Math.floor(Math.random() * baseMs)
  );
}

/**
 * OpenRouter `POST /embeddings` (OpenAI-compatible).
 * @returns {EmbeddingProvider}
 */
export function createOpenRouterEmbeddings({
  apiKey,
  baseUrl,
  model,
  dimensions,
  queryPrefix = "",
  documentPrefix = "",
  batchSize = 32,
  maxRetries = 4,
  fetchImpl = fetch,
  sleep = wait,
}) {
  async function request(inputs) {
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await fetchImpl(`${baseUrl}/embeddings`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "X-Title": "SANAD",
          },
          body: JSON.stringify({
            model,
            input: inputs,
            encoding_format: "float",
          }),
        });
      } catch (networkError) {
        if (attempt >= maxRetries)
          throw new EmbeddingError(`network: ${networkError.message}`, {
            retryable: true,
          });
        await sleep(backoffDelay(attempt));
        continue;
      }

      if (response.ok) {
        const body = await response.json();
        const rows = Array.isArray(body?.data)
          ? [...body.data].sort((a, b) => a.index - b.index)
          : [];
        if (rows.length !== inputs.length) {
          throw new EmbeddingError(
            `expected ${inputs.length} embeddings, got ${rows.length}`,
            { retryable: true },
          );
        }
        return rows.map((row) => {
          if (
            !Array.isArray(row.embedding) ||
            row.embedding.length !== dimensions
          ) {
            throw new EmbeddingError(
              `model ${model} returned ${row.embedding?.length ?? 0} dimensions, expected ${dimensions}`,
            );
          }
          return row.embedding;
        });
      }

      const retryable = response.status === 429 || response.status >= 500;
      const detail = retryable ? await response.text().catch(() => "") : "";
      // A daily quota (OpenRouter "free-models-per-day") won't clear in seconds: fail
      // fast so search falls back to keywords at once. Still retryable for a job later.
      const daily = response.status === 429 && /per-day/i.test(detail);
      if (!retryable || daily || attempt >= maxRetries) {
        const text = detail || (await response.text().catch(() => ""));
        throw new EmbeddingError(
          `embeddings failed (${response.status}): ${text.slice(0, 300)}`,
          {
            status: response.status,
            retryable,
          },
        );
      }
      await sleep(backoffDelay(attempt, response.headers.get("retry-after")));
    }
  }

  return {
    model,
    dimensions,
    async embedDocuments(texts, onBatch) {
      const out = [];
      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts
          .slice(i, i + batchSize)
          .map((t) => documentPrefix + t);
        out.push(...(await request(batch)));
        onBatch?.(out.length);
      }
      return out;
    },
    async embedQuery(text) {
      const [vector] = await request([queryPrefix + text]);
      return vector;
    },
  };
}

let provider = null;

/** The configured provider (memoized). */
export function getEmbeddingProvider() {
  if (provider) return provider;
  const c = getAiConfig();
  provider = createOpenRouterEmbeddings({
    apiKey: c.OPENROUTER_API_KEY,
    baseUrl: c.OPENROUTER_BASE_URL,
    model: c.AI_EMBEDDING_MODEL,
    dimensions: c.AI_EMBEDDING_DIMENSIONS,
    queryPrefix: c.AI_EMBEDDING_QUERY_PREFIX,
    documentPrefix: c.AI_EMBEDDING_DOCUMENT_PREFIX,
    batchSize: c.AI_EMBEDDING_BATCH_SIZE,
  });
  return provider;
}

/** pgvector text literal ("[0.1,0.2,...]") — how a vector is passed through supabase-js rpc(). */
export function toVectorLiteral(vector) {
  return `[${vector.join(",")}]`;
}

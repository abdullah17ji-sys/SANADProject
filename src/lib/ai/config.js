import { z } from "zod";

/**
 * AI layer configuration (NFR07). Server-only: none of these variables has a
 * NEXT_PUBLIC_ prefix, and this module refuses to load in the browser.
 *
 * Parsed lazily, so a missing AI variable only breaks the AI features, never the
 * rest of the app. Model names always come from env, never from code.
 */
if (typeof window !== "undefined") {
  throw new Error(
    "lib/ai/config.js was imported in the browser — never do this.",
  );
}

const int = (fallback) => z.coerce.number().int().positive().default(fallback);

const schema = z.object({
  OPENROUTER_API_KEY: z.string().min(1),
  OPENROUTER_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
  AI_CHAT_MODEL: z.string().min(1).optional(),
  AI_EMBEDDING_MODEL: z
    .string()
    .min(1)
    .default("nvidia/nemotron-3.5-embed-1b:free"),
  // Must equal the halfvec(N) dimension in the course_chunks migration.
  AI_EMBEDDING_DIMENSIONS: int(2048),
  // Asymmetric embedding models (Nemotron, E5, ...) need different prefixes for questions
  // and passages. Set both to "" for symmetric models such as text-embedding-3-*.
  AI_EMBEDDING_QUERY_PREFIX: z.string().default("query: "),
  AI_EMBEDDING_DOCUMENT_PREFIX: z.string().default("passage: "),
  AI_EMBEDDING_BATCH_SIZE: int(32),
  RAG_CHUNK_TOKENS: int(500),
  RAG_CHUNK_OVERLAP: z.coerce.number().min(0).max(0.5).default(0.15),
  RAG_TOP_K: int(8),
  RAG_CONTEXT_TOKENS: int(3000),
  CHAT_MAX_CHARS: int(2000),
  CHAT_DAILY_CAP: int(50),
  RAG_WORKER_SECRET: z.string().min(16).optional(),
});

export class AiConfigError extends Error {
  constructor(issues) {
    super(
      `AI configuration is invalid: ${issues.map((i) => i.path.join(".")).join(", ")}`,
    );
    this.name = "AiConfigError";
  }
}

let cached = null;

/** @returns {z.infer<typeof schema>} */
export function getAiConfig() {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) throw new AiConfigError(parsed.error.issues);
  cached = parsed.data;
  return cached;
}

/** Test hook: forget the parsed config so a test can change process.env. */
export function resetAiConfig() {
  cached = null;
}

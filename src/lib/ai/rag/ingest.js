import { createHash } from "node:crypto";
import { getAiConfig } from "@/lib/ai/config";
import {
  EmbeddingError,
  getEmbeddingProvider,
  toVectorLiteral,
} from "@/lib/ai/embeddings";
import { extractMaterial, ExtractError, MAX_PAGES } from "@/lib/ai/rag/extract";
import { chunkDocument } from "@/lib/ai/rag/chunk";
import { toSearchText } from "@/lib/ai/rag/normalize";
import { MAX_UPLOAD_BYTES } from "@/lib/courses/validation";
import {
  createIngestionRepository,
  hasExtractor,
  JobLostError,
} from "@/repositories/ingestion-repository";

export { JobLostError };

/**
 * Ingestion worker (FR72): claim -> download -> extract -> chunk -> embed -> store ->
 * activate. Server-only. Runs inside `after()` of the actions that enqueue a job, and from
 * the protected /api/rag/worker route (which also picks up stale jobs).
 *
 * @typedef {{ status: "ready" | "cancelled" | "unsupported" | "needs_ocr" | "failed" |
 *   "retry" | "lost", chunks?: number | null, error?: string }} JobResult
 */

export const MAX_ATTEMPTS = 3;
const HEARTBEAT_EVERY_PAGES = 10;
// after() shares the request's time limit: don't start a new job after this.
const DEFAULT_DEADLINE_MS = 45_000;

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/**
 * @param {{ id: string, material_id: string, attempts: number }} job a claimed job
 * @param {{ repo: any, embeddings: import("@/lib/ai/embeddings").EmbeddingProvider,
 *   config: { RAG_CHUNK_TOKENS: number, RAG_CHUNK_OVERLAP: number,
 *   AI_EMBEDDING_BATCH_SIZE?: number, maxAttempts?: number, maxFileBytes?: number,
 *   maxPages?: number } }} deps
 * @returns {Promise<JobResult>}
 */
export async function processJob(job, { repo, embeddings, config }) {
  const maxAttempts = config.maxAttempts ?? MAX_ATTEMPTS;
  const batchSize = config.AI_EMBEDDING_BATCH_SIZE ?? 32;
  const maxFileBytes = config.maxFileBytes ?? MAX_UPLOAD_BYTES;

  /** Terminal outcome without a new version. */
  const end = async (status, outcome) => {
    await repo.finish(job, outcome);
    return { status };
  };

  try {
    const material = await repo.getMaterial(job.material_id);
    if (!material || !material.aiEnabled) {
      return end("cancelled", {
        jobStatus: "cancelled",
        materialStatus: material ? "disabled" : null,
        error: null,
        clearChunks: false,
      });
    }
    if (!hasExtractor(material)) {
      return end("unsupported", {
        jobStatus: "failed",
        materialStatus: "unsupported",
        error: "no_extractor",
        clearChunks: true,
      });
    }

    // Still ours? Checked before touching the material, so a job cancelled since the
    // claim can't mark it "processing".
    await repo.heartbeat(job, { pagesDone: 0, pagesTotal: null });
    await repo.markProcessing(material.id);
    const data = await repo.download(material.fileUrl);
    // Storage enforces the upload limit, but the row's size is client-reported: re-check.
    if (data.length > maxFileBytes) {
      return end("failed", {
        jobStatus: "failed",
        materialStatus: "failed",
        error: "too_large",
        clearChunks: false,
      });
    }
    const fileHash = sha256(data);

    // Re-enabled or retried without a file change: the live chunks are still valid.
    if (
      fileHash === material.activeHash &&
      (await repo.hasChunks(material.id, fileHash))
    ) {
      await repo.activate(job.id, fileHash);
      return { status: "ready", chunks: null };
    }

    let extraction;
    try {
      extraction = await extractMaterial(data, {
        maxPages: config.maxPages ?? MAX_PAGES,
        onPage: async (done, total) => {
          if (done === total || done % HEARTBEAT_EVERY_PAGES === 0)
            await repo.heartbeat(job, { pagesDone: done, pagesTotal: total });
        },
      });
    } catch (error) {
      if (!(error instanceof ExtractError)) throw error;
      if (error.reason === "not_pdf")
        return end("unsupported", {
          jobStatus: "failed",
          materialStatus: "unsupported",
          error: "not_pdf",
          clearChunks: true,
        });
      // corrupt / encrypted / too many pages: retrying won't help.
      return end("failed", {
        jobStatus: "failed",
        materialStatus: "failed",
        error: error.reason,
        clearChunks: false,
      });
    }

    const chunks = extraction.needsOcr
      ? []
      : chunkDocument({
          pages: extraction.pages,
          courseTitle: material.courseTitle,
          materialTitle: material.title,
          maxTokens: config.RAG_CHUNK_TOKENS,
          overlap: config.RAG_CHUNK_OVERLAP,
        });
    if (!chunks.length) {
      // TODO(phase3-ocr): OCR these once the user approves the cost.
      return end("needs_ocr", {
        jobStatus: "failed",
        materialStatus: "needs_ocr",
        error: "needs_ocr",
        clearChunks: true,
      });
    }

    const progress = {
      pagesDone: extraction.pagesTotal,
      pagesTotal: extraction.pagesTotal,
      chunksTotal: chunks.length,
    };
    await repo.heartbeat(job, progress);

    for (let i = 0; i < chunks.length; i += batchSize) {
      const batch = chunks.slice(i, i + batchSize);
      const vectors = await embeddings.embedDocuments(
        batch.map((c) => c.embeddingText),
      );
      await repo.upsertChunks(
        batch.map((c, j) => ({
          course_id: material.courseId,
          academy_id: material.academyId,
          material_id: material.id,
          file_hash: fileHash,
          chunk_index: c.chunkIndex,
          content: c.content,
          embedding_text: c.embeddingText,
          // Headings are searchable too ("chapter 3", a section title).
          search_text: toSearchText([...c.headingPath, c.content].join("\n")),
          embedding: toVectorLiteral(vectors[j]),
          embedding_model: embeddings.model,
          page_start: c.pageStart,
          page_end: c.pageEnd,
          heading_path: c.headingPath,
          token_count: c.tokenCount,
          overlap_chars: c.overlapChars,
          language: c.language,
        })),
      );
      await repo.heartbeat(job, progress);
    }

    await repo.deleteChunksFrom(material.id, fileHash, chunks.length);
    await repo.activate(job.id, fileHash);
    return { status: "ready", chunks: chunks.length };
  } catch (error) {
    if (error instanceof JobLostError) return { status: "lost" };

    // Only a short code is stored: job rows are readable by enrolled students and the
    // material row reaches the browser. The details go to the server log.
    const code =
      error instanceof EmbeddingError ? "embedding_failed" : "internal_error";
    console.error("[rag] ingestion job failed", job.id, error);
    // Network / database / 5xx / 429 errors are worth another attempt; a 4xx from the
    // embedding API (bad key, wrong model, wrong dimensions) is not.
    const retryable = error instanceof EmbeddingError ? error.retryable : true;
    try {
      if (retryable && job.attempts < maxAttempts) {
        await repo.requeue(job, code);
        return { status: "retry", error: code };
      }
      await repo.finish(job, {
        jobStatus: "failed",
        materialStatus: "failed",
        error: code,
        clearChunks: false,
      });
    } catch (followUp) {
      if (followUp instanceof JobLostError) return { status: "lost" };
      throw followUp;
    }
    return { status: "failed", error: code };
  }
}

/**
 * Processes queued jobs until the queue is empty, `maxJobs` were done, the deadline
 * passed, or a retryable failure suggests the provider is down.
 * @returns {Promise<{ processed: number }>}
 */
export async function runWorker({
  repo,
  embeddings,
  config,
  maxJobs = 10,
  deadlineMs = DEFAULT_DEADLINE_MS,
  now = Date.now,
} = {}) {
  config ??= { ...getAiConfig(), maxAttempts: MAX_ATTEMPTS };
  repo ??= createIngestionRepository(undefined, {
    maxAttempts: config.maxAttempts,
  });
  embeddings ??= getEmbeddingProvider();

  const started = now();
  let processed = 0;
  while (processed < maxJobs && now() - started < deadlineMs) {
    const job = await repo.claimJob();
    if (!job) break;
    const result = await processJob(job, { repo, embeddings, config });
    processed++;
    if (result.status === "retry") break;
  }
  return { processed };
}

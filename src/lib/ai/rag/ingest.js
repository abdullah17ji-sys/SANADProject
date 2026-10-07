import { createHash } from "node:crypto";
import { getEmbeddingProvider } from "@/lib/ai/embeddings";
import { getAiConfig } from "@/lib/ai/config";
import { extractPptx, PptxError } from "@/lib/ai/rag/extract/pptx";
import { extractPdf, PdfError } from "@/lib/ai/rag/extract/pdf";
import { prepareChunks } from "@/lib/ai/rag/prepare";
import * as repo from "@/repositories/ingestion-repository";

const MAX_ATTEMPTS = 3;

const extractorFor = (material, deps) => {
  if (/\.pptx$/i.test(material.file_url)) return deps.extractPptx;
  if (/\.pdf$/i.test(material.file_url)) return deps.extractPdf;
  return null;
};

const defaultDeps = {
  repo,
  extractPptx,
  extractPdf,
  getEmbeddings: getEmbeddingProvider,
  getChunking: () => {
    const c = getAiConfig();
    return { maxTokens: c.RAG_CHUNK_TOKENS, overlap: c.RAG_CHUNK_OVERLAP };
  },
};

/** Runs one claimed job to the end. Never throws: failures are recorded on the job. */
export async function processJob(job, deps = defaultDeps) {
  const { repo: db } = deps;
  try {
    const material = await db.getJobMaterial(job.material_id);
    if (!material) {
      return await db.cancelJob(job, {
        materialStatus: "failed",
        message: "material_missing",
      });
    }
    await db.setMaterialStatus(material.id, "processing");

    if (!material.ai_enabled) {
      return await db.cancelJob(job, { materialStatus: "disabled" });
    }
    const extract = extractorFor(material, deps);
    if (!extract) {
      return await db.cancelJob(job, {
        materialStatus: "unsupported",
        message: "no_extractor",
      });
    }

    const file = await db.downloadMaterial(material.file_url);
    const fileHash = createHash("sha256").update(file).digest("hex");

    const { pages } = await extract(file);
    await db.updateJob(job.id, {
      file_hash: fileHash,
      pages_total: pages.length,
      pages_done: pages.length,
    });

    const chunks = prepareChunks(pages, {
      courseTitle: material.courses.title,
      materialTitle: material.title,
      chunking: deps.getChunking(),
    });
    if (!chunks.length) {
      return await db.cancelJob(job, {
        materialStatus: "needs_ocr",
        message: "no_text",
      });
    }
    await db.updateJob(job.id, { chunks_total: chunks.length });

    const embeddings = deps.getEmbeddings();
    const vectors = await embeddings.embedDocuments(
      chunks.map((c) => c.embeddingText),
      () => db.heartbeat(job.id),
    );

    await db.writeChunks({
      material,
      fileHash,
      model: embeddings.model,
      chunks,
      vectors,
    });
    await db.activateChunks(job.id, fileHash);
  } catch (error) {
    const permanent =
      error instanceof PptxError ||
      error instanceof PdfError ||
      error?.retryable === false ||
      error?.status === 401;
    await db.finishJobWithError(job, {
      message: String(error?.message ?? error).slice(0, 500),
      retry: !permanent && job.attempts < MAX_ATTEMPTS,
    });
  }
}

/** Claims and processes up to `maxJobs` jobs. @returns {Promise<number>} jobs processed */
export async function runIngestion({ maxJobs = 3 } = {}, deps = defaultDeps) {
  let processed = 0;
  while (processed < maxJobs) {
    const job = await deps.repo.claimJob();
    if (!job) break;
    await processJob(job, deps);
    processed++;
  }
  return processed;
}

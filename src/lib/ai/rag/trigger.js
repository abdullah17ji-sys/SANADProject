import { after } from "next/server";
import { runWorker } from "@/lib/ai/rag/ingest";
import { createIngestionRepository } from "@/repositories/ingestion-repository";

/**
 * Entry points for Server Actions (FR72). Callers must have authorized the user for the
 * material first (the course repository does, under RLS).
 *
 * Ingestion is best-effort from the instructor's point of view: a queue or worker problem
 * never fails the upload. It shows up on the material's AI status instead, and the
 * /api/rag/worker route picks up anything left behind.
 */

/** Queues the material now; runs the worker after the response is sent. */
export async function scheduleIngestion(materialId) {
  let queued;
  try {
    ({ queued } = await createIngestionRepository().enqueue(materialId));
  } catch (error) {
    console.error("[rag] could not enqueue material", materialId, error);
    return;
  }
  if (!queued) return;
  after(async () => {
    try {
      await runWorker();
    } catch (error) {
      console.error("[rag] ingestion worker failed", error);
    }
  });
}

/** Stops processing a material (AI switched off). Its chunks stay, hidden by ai_enabled. */
export async function cancelIngestion(materialId) {
  try {
    await createIngestionRepository().cancelActive(materialId);
  } catch (error) {
    console.error("[rag] could not cancel ingestion", materialId, error);
  }
}

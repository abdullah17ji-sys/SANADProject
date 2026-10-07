import { timingSafeEqual } from "node:crypto";
import { enqueueOrphanedMaterials } from "@/repositories/ingestion-repository";
import { runIngestion } from "@/lib/ai/rag/ingest";

export const maxDuration = 300;

function authorized(request) {
  const secret = process.env.RAG_WORKER_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  return (
    given.length === expected.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  );
}

/** Queues materials that missed their trigger, then processes up to 5 jobs. */
export async function POST(request) {
  if (!authorized(request)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const queued = await enqueueOrphanedMaterials();
    const processed = await runIngestion({ maxJobs: 5 });
    return Response.json({ queued, processed });
  } catch (error) {
    console.error("rag worker failed:", error);
    return Response.json({ error: "worker_failed" }, { status: 500 });
  }
}

import { timingSafeEqual } from "node:crypto";
import { runWorker } from "@/lib/ai/rag/ingest";
import { createIngestionRepository } from "@/repositories/ingestion-repository";

/**
 * FR72 ingestion worker endpoint, for a scheduler (e.g. Vercel Cron) or a manual kick.
 * Re-queues materials stuck without a job, then processes the queue (stale jobs whose
 * worker died are reclaimed by claim_ingestion_job).
 *
 * Auth: `Authorization: Bearer <RAG_WORKER_SECRET>`. Without the variable the route is
 * disabled (404), so it can never run open.
 */
export const maxDuration = 60;

function authorized(request, secret) {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(request) {
  const secret = process.env.RAG_WORKER_SECRET;
  if (!secret) return new Response(null, { status: 404 });
  if (!authorized(request, secret)) return new Response(null, { status: 401 });

  try {
    const repo = createIngestionRepository();
    const requeued = await repo.enqueueOrphans();
    const retried = await repo.enqueueRetryableFailures();
    const { processed } = await runWorker({ repo });
    return Response.json({ requeued, retried, processed });
  } catch (error) {
    console.error("[rag] worker route failed", error);
    return Response.json({ error: "worker_failed" }, { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;

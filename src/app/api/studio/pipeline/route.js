import { z } from "zod";
import { isSameOrigin } from "@/lib/auth/http";
import { hasOpenRouter } from "@/lib/studio/config";
import { getStudioProject, studioSession } from "@/repositories/studio-repository";
import {
  createPipelineJob,
  expireStalePipelineJobs,
  getLatestPipelineJob,
} from "@/lib/studio/pipeline/jobs";
import { PipelineOptionsSchema, isActiveJob, jobDisplayStatus } from "@/lib/studio/pipeline/plan";
import { runPipelineJob } from "@/lib/studio/pipeline/run";

/**
 * POST /api/studio/pipeline  { projectId, options? }
 *   "Generate full course": runs the buildFullCourse workflow INSIDE this request (every
 *   service needs the instructor's session cookies) and streams NDJSON progress events (see
 *   src/lib/studio/pipeline/run.js). Progress is mirrored into a studio_jobs row. Closing the
 *   connection cancels the run: nothing new is scheduled and the job ends "cancelled".
 *
 * GET /api/studio/pipeline?projectId=...
 *   The project's latest pipeline job (for a page that did not start the run).
 */
export const maxDuration = 800;

const HEARTBEAT_MS = 15_000;

const idSchema = z.string().uuid();
const bodySchema = z.object({
  projectId: idSchema,
  options: PipelineOptionsSchema.optional(),
});

const noStore = { "Cache-Control": "no-store" };
const fail = (code, status, extra = {}) =>
  Response.json({ ok: false, code, ...extra }, { status, headers: noStore });

export async function POST(request) {
  if (!isSameOrigin(request)) return fail("forbidden", 403);

  const json = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return fail("invalid", 400);
  const { projectId } = parsed.data;
  const options = parsed.data.options ?? PipelineOptionsSchema.parse(undefined);

  const session = await studioSession();
  if (!session) return fail("unauthenticated", 401);
  const project = await getStudioProject(projectId);
  if (!project) return fail("not_found", 404);
  if (project.stage === "published" || project.stage === "archived") return fail("invalid", 409);
  if (!hasOpenRouter()) return fail("not_configured", 503);

  await expireStalePipelineJobs(projectId);
  const latest = await getLatestPipelineJob(projectId);
  if (isActiveJob(latest)) return fail("busy", 409, { jobId: latest.id });

  const created = await createPipelineJob(projectId, { options, message: "starting" });
  if (!created.ok) return fail(created.reason ?? "unknown", 500);
  const jobId = created.job.id;

  const encoder = new TextEncoder();
  const abort = new AbortController();
  const onClientGone = () => abort.abort();
  request.signal?.addEventListener?.("abort", onClientGone, { once: true });
  let open = true;
  let heartbeat = null;

  const stream = new ReadableStream({
    // start() runs synchronously inside this handler, so the run keeps the request's async
    // context (cookies() for every service call).
    start(controller) {
      const send = (event) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
        }
      };
      // Long model calls can leave the connection silent for minutes; keep proxies from
      // closing it as idle.
      heartbeat = setInterval(() => send({ type: "ping" }), HEARTBEAT_MS);

      runPipelineJob({ projectId, jobId, options, signal: abort.signal, emit: send })
        .catch((error) => {
          console.error("[studio pipeline] route:", error);
          send({ type: "end", status: "failed", reason: "unknown", progress: 0, stage: null, counts: {} });
        })
        .finally(() => {
          clearInterval(heartbeat);
          request.signal?.removeEventListener?.("abort", onClientGone);
          if (open) {
            open = false;
            try {
              controller.close();
            } catch {
              // already closed
            }
          }
        });
    },
    cancel() {
      open = false;
      clearInterval(heartbeat);
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
      "X-Accel-Buffering": "no",
      "X-Studio-Job": jobId,
    },
  });
}

export async function GET(request) {
  const projectId = new URL(request.url).searchParams.get("projectId");
  if (!idSchema.safeParse(projectId).success) return fail("invalid", 400);
  const session = await studioSession();
  if (!session) return fail("unauthenticated", 401);
  const project = await getStudioProject(projectId);
  if (!project) return fail("not_found", 404);

  const job = await getLatestPipelineJob(projectId);
  return Response.json(
    {
      ok: true,
      stage: project.stage,
      job: job ? { ...job, displayStatus: jobDisplayStatus(job), active: isActiveJob(job) } : null,
    },
    { headers: noStore },
  );
}

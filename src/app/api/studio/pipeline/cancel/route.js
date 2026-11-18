import { z } from "zod";
import { isSameOrigin } from "@/lib/auth/http";
import { getStudioProject, studioSession } from "@/repositories/studio-repository";
import { cancelPipelineJob, getPipelineJob } from "@/lib/studio/pipeline/jobs";

/**
 * POST /api/studio/pipeline/cancel  { projectId, jobId }
 * Marks a running "Generate full course" job cancelled. The request running it checks the row
 * between steps and stops scheduling new work; the step in flight finishes and is kept.
 */
const bodySchema = z.object({ projectId: z.string().uuid(), jobId: z.string().uuid() });

const noStore = { "Cache-Control": "no-store" };
const fail = (code, status) => Response.json({ ok: false, code }, { status, headers: noStore });

export async function POST(request) {
  if (!isSameOrigin(request)) return fail("forbidden", 403);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("invalid", 400);
  const { projectId, jobId } = parsed.data;

  const session = await studioSession();
  if (!session) return fail("unauthenticated", 401);
  const project = await getStudioProject(projectId);
  if (!project) return fail("not_found", 404);
  const job = await getPipelineJob(jobId);
  if (!job || job.projectId !== projectId) return fail("not_found", 404);

  const result = await cancelPipelineJob(jobId);
  if (!result.ok) {
    // Already finished: report its final state rather than an error.
    if (result.reason === "invalid" && result.job) {
      return Response.json({ ok: true, job: result.job, alreadyFinished: true }, { headers: noStore });
    }
    return fail(result.reason ?? "unknown", result.reason === "not_found" ? 404 : 500);
  }
  return Response.json({ ok: true, job: result.job }, { headers: noStore });
}

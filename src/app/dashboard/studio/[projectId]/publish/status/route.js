import { z } from "zod";
import { studioSession } from "@/repositories/studio-repository";
import { createPublishRepository } from "@/repositories/studio-publish-repository";

/**
 * GET: progress of the newest publish job of a project, polled by the Publish tab while the
 * publish Server Action runs (the browser runs Server Actions one at a time, so progress can't
 * be another action). Caller's session: RLS only returns the caller's own project's jobs.
 */
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

export async function GET(_request, { params }) {
  const { projectId } = await params;
  if (!idSchema.safeParse(projectId).success) return Response.json({ job: null }, { status: 404 });
  const s = await studioSession();
  if (!s) return Response.json({ job: null }, { status: 401 });

  const job = await createPublishRepository(s).latestPublishJob(projectId);
  return Response.json(
    {
      job: job
        ? { status: job.status, progress: job.progress, message: job.message, updatedAt: job.updatedAt }
        : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

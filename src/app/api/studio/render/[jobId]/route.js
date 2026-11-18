import { z } from "zod";
import { getRenderJob } from "@/lib/studio/video/service";

/**
 * GET /api/studio/render/<jobId> — status of a render job, polled every 3s by the Video tab.
 * Runs under the caller's session (RLS): another instructor's job is a 404.
 * When the job succeeded, `video` carries 6h signed play + download URLs.
 */

export const dynamic = "force-dynamic";

const STATUS = { invalid: 400, unauthenticated: 401, forbidden: 403, not_found: 404 };

export async function GET(_request, { params }) {
  const { jobId } = await params;
  if (!z.string().uuid().safeParse(jobId).success) {
    return Response.json({ ok: false, reason: "invalid" }, { status: 400 });
  }
  const res = await getRenderJob(jobId);
  const headers = { "Cache-Control": "no-store" };
  if (!res.ok) {
    return Response.json(res, { status: STATUS[res.reason] ?? 500, headers });
  }
  return Response.json({ ok: true, job: res.job, video: res.video }, { headers });
}

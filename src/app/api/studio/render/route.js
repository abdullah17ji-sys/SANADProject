import { z } from "zod";
import { requestRender } from "@/lib/studio/video/service";

/**
 * POST /api/studio/render  { "lessonId": "<uuid>" } — queue an MP4 render of a lesson.
 * Same as the Video tab's "Render MP4" button; runs under the caller's session (RLS).
 * The job is picked up by `npm run studio:render-worker`.
 */

export const dynamic = "force-dynamic";

const bodySchema = z.object({ lessonId: z.string().uuid() });
const STATUS = { invalid: 400, unauthenticated: 401, forbidden: 403, not_found: 404 };

export async function POST(request) {
  // JSON only: a cross-site form/text POST cannot set this without a CORS preflight.
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json({ ok: false, reason: "invalid" }, { status: 415 });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, reason: "invalid" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ ok: false, reason: "invalid" }, { status: 400 });

  const res = await requestRender(parsed.data.lessonId);
  if (!res.ok) return Response.json(res, { status: STATUS[res.reason] ?? 500 });
  return Response.json({ ok: true, job: res.job }, { status: res.reused ? 200 : 201 });
}

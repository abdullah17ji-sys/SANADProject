"use server";

import { z } from "zod";
import { isInstructor } from "@/repositories/academy-repository";
import {
  buildVideoProps,
  cancelRender,
  getRenderJob,
  requestRender,
} from "@/lib/studio/video/service";

/**
 * Server Actions of the Video tab. Public POST endpoints: each one validates its input and
 * checks the caller is an instructor; the services re-read the session and run under RLS, so a
 * lesson/job of another instructor is simply "not_found".
 */

const idSchema = z.string().uuid();

async function guard(id) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { error: { ok: false, reason: "invalid" } };
  if (!(await isInstructor())) return { error: { ok: false, reason: "forbidden" } };
  return { id: parsed.data };
}

/** Remotion props for the in-page preview (signed narration URLs, 6h). */
export async function loadPreviewAction(lessonId) {
  const g = await guard(lessonId);
  if (g.error) return g.error;
  const res = await buildVideoProps(g.id, { signed: true });
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, props: res.props, stats: res.stats };
}

export async function requestRenderAction(lessonId) {
  const g = await guard(lessonId);
  if (g.error) return g.error;
  const res = await requestRender(g.id);
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, job: res.job };
}

export async function cancelRenderAction(jobId) {
  const g = await guard(jobId);
  if (g.error) return g.error;
  const res = await cancelRender(g.id);
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, job: res.job };
}

/** Fresh signed URLs for a finished render (e.g. after the 6h links expired). */
export async function refreshVideoAction(jobId) {
  const g = await guard(jobId);
  if (g.error) return g.error;
  const res = await getRenderJob(g.id);
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true, job: res.job, video: res.video };
}

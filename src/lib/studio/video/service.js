import { z } from "zod";
import {
  STUDIO_BUCKET,
  getStudioLesson,
  getStudioProject,
  listStudioLessons,
  studioFailure,
  studioSession,
} from "@/repositories/studio-repository";
import { StoryboardSchema } from "@/lib/studio/schemas";
import { narrationFromMedia, toVideoProps, videoFileName } from "./props.js";

/**
 * AI Studio video feature: preview props, render jobs and rendered MP4s.
 *
 * Server-only. Everything runs under the CALLER'S Supabase session, so RLS on studio_* and on
 * the private "studio-media" bucket is the ownership boundary. The actual rendering happens in
 * scripts/studio-render-worker.mjs, which picks up the studio_jobs rows queued here.
 *
 * Every export returns { ok: true, ... } or { ok: false, reason }.
 */

/** Signed URLs for narration audio and videos live this long (seconds). */
export const SIGNED_URL_TTL = 6 * 60 * 60;
export const RENDER_JOB_KIND = "render";
export const ACTIVE_JOB_STATUSES = ["queued", "running"];

const idSchema = z.string().uuid();

const JOB_COLUMNS =
  "id, project_id, lesson_id, kind, status, progress, message, result, error, created_at, updated_at";
const MEDIA_COLUMNS =
  "id, project_id, lesson_id, kind, scene_id, storage_path, mime_type, duration_ms, meta, status, created_at, updated_at";

export function mapJob(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    lessonId: row.lesson_id,
    kind: row.kind,
    status: row.status,
    progress: row.progress ?? 0,
    message: row.message ?? "",
    error: row.error ?? "",
    result: row.result ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Sign many storage paths at once -> Map(path -> url). Missing/failed paths are omitted. */
async function signPaths(supabase, paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  const map = new Map();
  if (!unique.length) return map;
  const { data, error } = await supabase.storage
    .from(STUDIO_BUCKET)
    .createSignedUrls(unique, SIGNED_URL_TTL);
  if (error || !Array.isArray(data)) return map;
  for (const item of data) {
    if (item?.signedUrl && item.path) map.set(item.path, item.signedUrl);
  }
  return map;
}

async function signVideo(supabase, media, title) {
  if (!media?.storage_path) return null;
  const bucket = supabase.storage.from(STUDIO_BUCKET);
  const [play, download] = await Promise.all([
    bucket.createSignedUrl(media.storage_path, SIGNED_URL_TTL),
    bucket.createSignedUrl(media.storage_path, SIGNED_URL_TTL, { download: videoFileName(title) }),
  ]);
  if (play.error || !play.data?.signedUrl) return null;
  return {
    id: media.id,
    url: play.data.signedUrl,
    downloadUrl: download.data?.signedUrl ?? play.data.signedUrl,
    durationMs: media.duration_ms ?? null,
    jobId: media.meta?.jobId ?? null,
    createdAt: media.created_at,
  };
}

async function loadNarrationRows(supabase, lessonId) {
  const { data, error } = await supabase
    .from("studio_media")
    .select(MEDIA_COLUMNS)
    .eq("lesson_id", lessonId)
    .eq("kind", "narration")
    .eq("status", "ready");
  if (error) return { ok: false, error };
  return { ok: true, rows: data ?? [] };
}

/**
 * Remotion props for one lesson (VideoPropsSchema).
 * signed=true: narration audio URLs are signed for 6h (preview / render).
 * signed=false: no URLs (silent), but scene timing still follows the narration durations.
 */
export async function buildVideoProps(lessonId, { signed = true } = {}) {
  if (!idSchema.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };

  const lesson = await getStudioLesson(lessonId);
  if (!lesson) return { ok: false, reason: "not_found" };
  const project = await getStudioProject(lesson.projectId);
  if (!project) return { ok: false, reason: "not_found" };
  if (!lesson.storyboard) return { ok: false, reason: "invalid" };

  const media = await loadNarrationRows(s.supabase, lesson.id);
  if (!media.ok) return studioFailure(media.error);

  const urls = signed
    ? await signPaths(s.supabase, media.rows.map((r) => r.storage_path))
    : new Map();
  const narration = narrationFromMedia(media.rows, urls, { keepTiming: !signed });

  const built = toVideoProps({ project, lesson, narration });
  if (!built.ok) return { ok: false, reason: "invalid" };
  return { ok: true, props: built.props, stats: built.stats };
}

/** Latest render job of a lesson that is still queued or running, or null. */
async function activeJob(supabase, lessonId) {
  const { data } = await supabase
    .from("studio_jobs")
    .select(JOB_COLUMNS)
    .eq("lesson_id", lessonId)
    .eq("kind", RENDER_JOB_KIND)
    .in("status", ACTIVE_JOB_STATUSES)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? mapJob(data) : null;
}

/**
 * Queue an MP4 render of a lesson. The render worker (npm run studio:render-worker) claims it.
 * Re-requesting while a render is queued/running returns that job instead of a duplicate.
 */
export async function requestRender(lessonId) {
  if (!idSchema.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };

  const lesson = await getStudioLesson(lessonId);
  if (!lesson) return { ok: false, reason: "not_found" };
  if (lesson.storyboardStatus !== "ready" || !StoryboardSchema.safeParse(lesson.storyboard).success) {
    return { ok: false, reason: "invalid" };
  }

  const existing = await activeJob(s.supabase, lesson.id);
  if (existing) return { ok: true, job: existing, reused: true };

  const { data, error } = await s.supabase
    .from("studio_jobs")
    .insert({
      project_id: lesson.projectId,
      lesson_id: lesson.id,
      kind: RENDER_JOB_KIND,
      status: "queued",
      progress: 0,
      result: { lessonId: lesson.id },
    })
    .select(JOB_COLUMNS)
    .single();
  if (error) return studioFailure(error);
  return { ok: true, job: mapJob(data) };
}

/** Cancel a queued or running render. The worker notices and stops. */
export async function cancelRender(jobId) {
  if (!idSchema.safeParse(jobId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("studio_jobs")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", jobId)
    .eq("kind", RENDER_JOB_KIND)
    .in("status", ACTIVE_JOB_STATUSES)
    .select(JOB_COLUMNS)
    .maybeSingle();
  if (error) return studioFailure(error);
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, job: mapJob(data) };
}

/** The rendered video row a finished job produced (by result.mediaId, else meta.jobId). */
async function videoOfJob(supabase, job) {
  const mediaId = job.result?.mediaId;
  let query = supabase
    .from("studio_media")
    .select(MEDIA_COLUMNS)
    .eq("kind", "video")
    .eq("status", "ready");
  query = idSchema.safeParse(mediaId).success
    ? query.eq("id", mediaId)
    : query.eq("lesson_id", job.lessonId).eq("meta->>jobId", job.id);
  const { data } = await query.limit(1).maybeSingle();
  return data ?? null;
}

/** One render job (for polling) + the signed video when it succeeded. */
export async function getRenderJob(jobId) {
  if (!idSchema.safeParse(jobId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("studio_jobs")
    .select(JOB_COLUMNS)
    .eq("id", jobId)
    .eq("kind", RENDER_JOB_KIND)
    .maybeSingle();
  if (error) return studioFailure(error);
  if (!data) return { ok: false, reason: "not_found" };
  const job = mapJob(data);

  let video = null;
  if (job.status === "succeeded" && job.lessonId) {
    const media = await videoOfJob(s.supabase, job);
    const lesson = media ? await getStudioLesson(job.lessonId) : null;
    video = media ? await signVideo(s.supabase, media, lesson?.title) : null;
  }
  return { ok: true, job, video };
}

/** Narration scenes of a storyboard that have ready audio. */
export function countNarrated(storyboard, narrationRows) {
  const scenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes : [];
  const ready = new Set(
    (narrationRows ?? [])
      .filter((r) => r.status === "ready" && r.scene_id && r.storage_path)
      .map((r) => r.scene_id),
  );
  return {
    sceneCount: scenes.length,
    narratedCount: scenes.filter((sc) => ready.has(sc.id)).length,
    estimatedSec: scenes.reduce(
      (acc, sc) => acc + (Number.isFinite(sc?.durationHintSec) ? sc.durationHintSec : 8),
      0,
    ),
  };
}

/**
 * Everything the Video tab shows: per lesson readiness, latest render job and latest video.
 */
export async function getVideoOverview(projectId) {
  if (!idSchema.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const project = await getStudioProject(projectId);
  if (!project) return { ok: false, reason: "not_found" };

  const lessons = await listStudioLessons(projectId);

  const [mediaRes, jobsRes] = await Promise.all([
    s.supabase
      .from("studio_media")
      .select(MEDIA_COLUMNS)
      .eq("project_id", projectId)
      .in("kind", ["narration", "video"])
      .order("created_at", { ascending: false }),
    s.supabase
      .from("studio_jobs")
      .select(JOB_COLUMNS)
      .eq("project_id", projectId)
      .eq("kind", RENDER_JOB_KIND)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);
  if (mediaRes.error) return studioFailure(mediaRes.error);
  if (jobsRes.error) return studioFailure(jobsRes.error);

  const narrationByLesson = new Map();
  const latestVideo = new Map();
  for (const row of mediaRes.data ?? []) {
    if (!row.lesson_id) continue;
    if (row.kind === "narration") {
      if (!narrationByLesson.has(row.lesson_id)) narrationByLesson.set(row.lesson_id, []);
      narrationByLesson.get(row.lesson_id).push(row);
    } else if (row.kind === "video" && row.status === "ready" && !latestVideo.has(row.lesson_id)) {
      latestVideo.set(row.lesson_id, row); // rows are newest first
    }
  }
  const latestJob = new Map();
  for (const row of jobsRes.data ?? []) {
    if (row.lesson_id && !latestJob.has(row.lesson_id)) latestJob.set(row.lesson_id, mapJob(row));
  }

  const items = await Promise.all(
    lessons.map(async (lesson) => {
      const storyboardOk =
        lesson.storyboardStatus === "ready" && StoryboardSchema.safeParse(lesson.storyboard).success;
      const counts = countNarrated(
        storyboardOk ? lesson.storyboard : null,
        narrationByLesson.get(lesson.id),
      );
      return {
        id: lesson.id,
        title: lesson.title,
        moduleKey: lesson.moduleKey,
        lessonKey: lesson.lessonKey,
        position: lesson.position,
        storyboardStatus: lesson.storyboardStatus,
        storyboardReady: storyboardOk,
        ...counts,
        job: latestJob.get(lesson.id) ?? null,
        video: await signVideo(s.supabase, latestVideo.get(lesson.id), lesson.title),
      };
    }),
  );

  return {
    ok: true,
    project: { id: project.id, title: project.title, language: project.language },
    lessons: items,
  };
}

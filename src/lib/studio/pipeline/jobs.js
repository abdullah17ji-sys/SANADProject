import { studioFailure, studioSession } from "@/repositories/studio-repository";
import { PIPELINE_JOB_KIND, STALE_JOB_MS } from "@/lib/studio/pipeline/plan";

/**
 * studio_jobs rows of kind "pipeline" + the media summary the overview needs. Server-only;
 * runs under the caller's session (RLS: owners of the project only). Mutators return
 * { ok: true, ... } or { ok: false, reason }.
 */

const JOB_COLUMNS = "id, project_id, lesson_id, kind, status, progress, message, result, error, created_at, updated_at";

export function mapJob(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    kind: row.kind,
    status: row.status,
    progress: row.progress ?? 0,
    message: row.message ?? "",
    result: row.result ?? null,
    error: row.error ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const clip = (value, max) => (typeof value === "string" ? value.slice(0, max) : value);
const clampProgress = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

/** Start a pipeline job (status "running"). */
export async function createPipelineJob(projectId, { options, message = "" } = {}) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("studio_jobs")
    .insert({
      project_id: projectId,
      kind: PIPELINE_JOB_KIND,
      status: "running",
      progress: 0,
      message: clip(message, 500),
      result: { options: options ?? null },
    })
    .select(JOB_COLUMNS)
    .single();
  if (error) return studioFailure(error);
  return { ok: true, job: mapJob(data) };
}

/**
 * Partial update. Progress writes leave `status` alone so a cancel from elsewhere is never
 * overwritten mid-run; only the final write sets it.
 * @param {string} jobId
 * @param {{ status?: string, progress?: number, message?: string, result?: object, error?: string | null }} patch
 */
export async function updatePipelineJob(jobId, patch) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = { updated_at: new Date().toISOString() };
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.progress !== undefined) row.progress = clampProgress(patch.progress);
  if (patch.message !== undefined) row.message = clip(patch.message, 500);
  if (patch.result !== undefined) row.result = patch.result;
  if (patch.error !== undefined) row.error = clip(patch.error, 1000);
  const { data, error } = await s.supabase
    .from("studio_jobs")
    .update(row)
    .eq("id", jobId)
    .eq("kind", PIPELINE_JOB_KIND)
    .select(JOB_COLUMNS)
    .maybeSingle();
  if (error) return studioFailure(error);
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, job: mapJob(data) };
}

export async function getPipelineJob(jobId) {
  const s = await studioSession();
  if (!s) return null;
  const { data, error } = await s.supabase
    .from("studio_jobs")
    .select(JOB_COLUMNS)
    .eq("id", jobId)
    .eq("kind", PIPELINE_JOB_KIND)
    .maybeSingle();
  if (error || !data) return null;
  return mapJob(data);
}

/** The project's most recent pipeline job, or null. */
export async function getLatestPipelineJob(projectId) {
  const s = await studioSession();
  if (!s) return null;
  const { data, error } = await s.supabase
    .from("studio_jobs")
    .select(JOB_COLUMNS)
    .eq("project_id", projectId)
    .eq("kind", PIPELINE_JOB_KIND)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return mapJob(data);
}

/** Cancel a queued/running job. A finished job is left as it is (reason "invalid"). */
export async function cancelPipelineJob(jobId) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("studio_jobs")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", jobId)
    .eq("kind", PIPELINE_JOB_KIND)
    .in("status", ["queued", "running"])
    .select(JOB_COLUMNS)
    .maybeSingle();
  if (error) return studioFailure(error);
  if (!data) {
    const existing = await getPipelineJob(jobId);
    return existing ? { ok: false, reason: "invalid", job: existing } : { ok: false, reason: "not_found" };
  }
  return { ok: true, job: mapJob(data) };
}

/** Running rows nobody has touched for STALE_JOB_MS come from a request that died: close them. */
export async function expireStalePipelineJobs(projectId, now = Date.now()) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const cutoff = new Date(now - STALE_JOB_MS).toISOString();
  const { error } = await s.supabase
    .from("studio_jobs")
    .update({ status: "failed", error: "interrupted", updated_at: new Date(now).toISOString() })
    .eq("project_id", projectId)
    .eq("kind", PIPELINE_JOB_KIND)
    .in("status", ["queued", "running"])
    .lt("updated_at", cutoff);
  if (error) return studioFailure(error);
  return { ok: true };
}

/** Narration / video rows of a project (no URLs, just what the overview counts). */
export async function listProjectMediaSummary(projectId) {
  const s = await studioSession();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("studio_media")
    .select("lesson_id, kind, scene_id, status")
    .eq("project_id", projectId)
    .in("kind", ["narration", "video"]);
  if (error || !data) return [];
  return data.map((m) => ({ lessonId: m.lesson_id, kind: m.kind, sceneId: m.scene_id, status: m.status }));
}

/**
 * studio_jobs bookkeeping for the render worker. Every function takes a SERVICE-ROLE Supabase
 * client (the worker has no user session). State transitions are guarded by the current status
 * in the WHERE clause, so a job the instructor cancelled is never resurrected.
 */

export const RENDER_KIND = "render";
export const STUDIO_BUCKET = "studio-media";

const now = () => new Date().toISOString();
const clip = (text, max) => String(text ?? "").slice(0, max);

/**
 * Claim the oldest queued render job: UPDATE ... WHERE status = 'queued' RETURNING. If another
 * worker wins the race the update returns no row and we try the next candidate.
 * @returns {Promise<object | null>} the claimed job row
 */
export async function claimNextJob(supabase, { batch = 5 } = {}) {
  const { data: candidates, error } = await supabase
    .from("studio_jobs")
    .select("id")
    .eq("kind", RENDER_KIND)
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(batch);
  if (error) throw new Error(`Could not list queued jobs: ${error.message}`);
  for (const { id } of candidates ?? []) {
    const { data, error: claimError } = await supabase
      .from("studio_jobs")
      .update({ status: "running", progress: 0, message: "Starting render", error: null, updated_at: now() })
      .eq("id", id)
      .eq("status", "queued")
      .select("id, project_id, lesson_id, kind, status, result, created_at")
      .maybeSingle();
    if (claimError) throw new Error(`Could not claim job ${id}: ${claimError.message}`);
    if (data) return data;
  }
  return null;
}

/**
 * Update progress of a running job. Returns false when the job is no longer running (cancelled
 * by the instructor or deleted) so the caller can abort the render.
 */
export async function reportProgress(supabase, jobId, { progress, message }) {
  const patch = { updated_at: now() };
  if (Number.isFinite(progress)) patch.progress = Math.max(0, Math.min(100, Math.round(progress)));
  if (message !== undefined) patch.message = clip(message, 500);
  const { data, error } = await supabase
    .from("studio_jobs")
    .update(patch)
    .eq("id", jobId)
    .eq("status", "running")
    .select("id")
    .maybeSingle();
  if (error) return true; // transient DB error: keep rendering, try again next tick
  return Boolean(data);
}

/**
 * Throttle progress writes: at most one every `intervalMs`, plus whenever the integer percentage
 * jumps by `minStep` or more. `onStopped` fires once if the job stopped running.
 */
export function createProgressReporter(supabase, jobId, { intervalMs = 2000, minStep = 5, onStopped, clock = Date.now } = {}) {
  let lastAt = 0;
  let lastValue = -1;
  let inFlight = false;
  let stopped = false;
  return function report(progress, message) {
    if (stopped || inFlight) return;
    const value = Math.round(progress);
    const due = clock() - lastAt >= intervalMs || value - lastValue >= minStep;
    if (!due || value === lastValue) return;
    inFlight = true;
    lastAt = clock();
    lastValue = value;
    reportProgress(supabase, jobId, { progress: value, message })
      .then((running) => {
        if (!running && !stopped) {
          stopped = true;
          onStopped?.();
        }
      })
      .finally(() => {
        inFlight = false;
      });
  };
}

export async function completeJob(supabase, jobId, result) {
  const { data, error } = await supabase
    .from("studio_jobs")
    .update({ status: "succeeded", progress: 100, message: "Done", error: null, result, updated_at: now() })
    .eq("id", jobId)
    .eq("status", "running")
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Could not complete job ${jobId}: ${error.message}`);
  return Boolean(data);
}

export async function failJob(supabase, jobId, err) {
  const message = err instanceof Error ? err.message : String(err ?? "Render failed");
  await supabase
    .from("studio_jobs")
    .update({ status: "failed", message: "Render failed", error: clip(message, 1000), updated_at: now() })
    .eq("id", jobId)
    .eq("status", "running");
}

/** Put a job back in the queue (worker shutting down mid-render). */
export async function requeueJob(supabase, jobId) {
  await supabase
    .from("studio_jobs")
    .update({ status: "queued", progress: 0, message: "Re-queued: render worker stopped", updated_at: now() })
    .eq("id", jobId)
    .eq("status", "running");
}

/**
 * Jobs left "running" by a worker that crashed: no progress for `staleMs` -> failed, so the
 * instructor can retry instead of watching a frozen progress bar forever.
 */
export async function failStaleJobs(supabase, { staleMs = 15 * 60 * 1000 } = {}) {
  const cutoff = new Date(Date.now() - staleMs).toISOString();
  const { data } = await supabase
    .from("studio_jobs")
    .update({
      status: "failed",
      message: "Render failed",
      error: "The render worker stopped while rendering. Please try again.",
      updated_at: now(),
    })
    .eq("kind", RENDER_KIND)
    .eq("status", "running")
    .lt("updated_at", cutoff)
    .select("id");
  return (data ?? []).length;
}

/** Project + lesson + ready narration rows for a job, read with the service client. */
export async function loadRenderInputs(supabase, job) {
  const lessonId = job.lesson_id ?? job.result?.lessonId;
  if (!lessonId) throw new Error("Job has no lesson");
  const { data: lesson, error: lessonError } = await supabase
    .from("studio_lessons")
    .select("id, project_id, title, storyboard, storyboard_status")
    .eq("id", lessonId)
    .maybeSingle();
  if (lessonError) throw new Error(`Could not load lesson: ${lessonError.message}`);
  if (!lesson || lesson.project_id !== job.project_id) throw new Error("Lesson not found");
  if (lesson.storyboard_status !== "ready" || !lesson.storyboard) {
    throw new Error("The lesson storyboard is not ready");
  }
  const { data: project, error: projectError } = await supabase
    .from("studio_projects")
    .select("id, title, language, settings")
    .eq("id", job.project_id)
    .maybeSingle();
  if (projectError) throw new Error(`Could not load project: ${projectError.message}`);
  if (!project) throw new Error("Project not found");
  const { data: narration, error: mediaError } = await supabase
    .from("studio_media")
    .select("id, kind, scene_id, storage_path, duration_ms, meta, status, created_at, updated_at")
    .eq("lesson_id", lesson.id)
    .eq("kind", "narration")
    .eq("status", "ready");
  if (mediaError) throw new Error(`Could not load narration: ${mediaError.message}`);
  return { project, lesson, narrationRows: narration ?? [] };
}

/** Sign narration paths with the service client -> Map(path -> url). */
export async function signNarration(supabase, rows, ttlSec = 6 * 60 * 60) {
  const paths = [...new Set(rows.map((r) => r.storage_path).filter(Boolean))];
  const map = new Map();
  if (!paths.length) return map;
  const { data, error } = await supabase.storage.from(STUDIO_BUCKET).createSignedUrls(paths, ttlSec);
  if (error) throw new Error(`Could not sign narration audio: ${error.message}`);
  for (const item of data ?? []) if (item?.signedUrl && item.path) map.set(item.path, item.signedUrl);
  return map;
}

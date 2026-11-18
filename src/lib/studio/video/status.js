/**
 * Pure UI-state helpers of the Video tab. Browser-safe (no imports).
 */

export const ACTIVE_STATUSES = ["queued", "running"];
export const POLL_INTERVAL_MS = 3000;
/** After this many polls with the job still queued, hint that the worker may not be running. */
export const QUEUED_HINT_AFTER_POLLS = 7;

export function isActiveJob(job) {
  return Boolean(job && ACTIVE_STATUSES.includes(job.status));
}

/**
 * Badge state of a lesson card.
 * @returns {"not_ready" | "ready" | "queued" | "running" | "rendered" | "failed"}
 */
export function lessonVideoState({ storyboardReady, job, video }) {
  if (job?.status === "queued") return "queued";
  if (job?.status === "running") return "running";
  if (job?.status === "failed" && !video) return "failed";
  if (video) return "rendered";
  if (job?.status === "failed") return "failed";
  return storyboardReady ? "ready" : "not_ready";
}

/** Which step a running render is in, from its progress (see scripts/studio-render/render.mjs). */
export function renderPhase(progress) {
  const p = Number(progress) || 0;
  if (p < 5) return "preparing";
  if (p < 94) return "rendering";
  return "uploading";
}

/** 83_500 -> "1:24", 3_725_000 -> "1:02:05". */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Narration checklist state: "none" | "partial" | "complete". */
export function narrationState(narratedCount, sceneCount) {
  if (!sceneCount || !narratedCount) return "none";
  return narratedCount >= sceneCount ? "complete" : "partial";
}

import {
  BrandSchema,
  ProjectSettingsSchema,
  StoryboardSchema,
  VideoPropsSchema,
} from "../schemas.js";

/**
 * Pure storyboard + narration -> Remotion "LessonVideo" input props.
 *
 * Shared by the Next.js app (preview / buildVideoProps) AND the plain-Node render worker
 * (scripts/studio-render-worker.mjs imports this file by relative path). So: RELATIVE imports
 * with explicit extensions only, no "@/" alias, no server-only modules, no I/O.
 *
 * Timing model (mirrors lessonVideoDuration / sceneTimeline in src/studio-video):
 *   - Scenes play back to back. Entering scene i (i > 0) overlaps the previous one by
 *     `transitionFrames`, or 0 frames when its motion.transition is "none" (hard cut).
 *     total = sum(durationInFrames) - sum(overlaps).
 *   - A scene's narration starts once its incoming transition is over, so each scene lasts
 *     overlapIn + audio + a short tail: two voices never overlap and nothing is cut off.
 *   - Silent scenes (no narration yet) use the storyboard's durationHintSec instead of audio.
 */

export const DEFAULT_FPS = 30;
export const DEFAULT_TRANSITION_FRAMES = 12;
export const MAX_TRANSITION_FRAMES = 30;
/** Breathing room after the narration ends, before the next scene starts transitioning in. */
export const NARRATION_TAIL_MS = 700;
/** Shortest scene we will ever produce, in seconds (keeps entrance animations readable). */
export const MIN_SCENE_SEC = 2;

// ProjectSettingsSchema uses zod-4 `.default({})` on nested objects, which does NOT apply the
// inner defaults (readSettings({}) yields { brand: {}, video: {} }), so parse each part ourselves.
const VideoSettingsSchema = ProjectSettingsSchema.shape.video.unwrap();

/**
 * Brand + video settings with every default filled in, whatever is stored. Each part is parsed
 * on its own so a valid brand survives an invalid sibling (e.g. an out-of-range video.fps).
 */
export function resolveVideoSettings(rawSettings) {
  const raw = rawSettings && typeof rawSettings === "object" ? rawSettings : {};
  const part = (schema, value) => {
    const parsed = schema.safeParse(value ?? {});
    return parsed.success ? parsed.data : schema.parse({});
  };
  return { brand: part(BrandSchema, raw.brand), video: part(VideoSettingsSchema, raw.video) };
}

const clampInt = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

/** Overlap of the transition INTO a scene (0 for the first scene and for hard cuts). */
export function incomingOverlap(scene, index, transitionFrames) {
  if (index === 0 || scene?.motion?.transition === "none") return 0;
  return transitionFrames;
}

/**
 * Frames for one scene: incoming transition + narration (or hint) + tail.
 * @param {{ durationMs?: number | null, durationHintSec?: number, fps: number,
 *   overlapIn: number }} input
 */
export function sceneDurationInFrames({ durationMs, durationHintSec, fps, overlapIn = 0 }) {
  const hasAudio = Number.isFinite(durationMs) && durationMs > 0;
  const seconds = hasAudio
    ? (durationMs + NARRATION_TAIL_MS) / 1000
    : Number.isFinite(durationHintSec) && durationHintSec > 0
      ? durationHintSec
      : 8;
  const body = Math.ceil(Math.max(seconds, MIN_SCENE_SEC) * fps);
  return Math.max(1, body + overlapIn);
}

/**
 * Total frames of a props object: sum of scenes minus the overlap of each transition (none for
 * hard cuts; never more than half of either neighbour). Same formula as lessonVideoDuration.
 */
export function totalDurationInFrames(props) {
  const scenes = Array.isArray(props?.scenes) ? props.scenes : [];
  if (!scenes.length) return 1;
  const tf = clampInt(Number.isFinite(props.transitionFrames) ? props.transitionFrames : 0, 0, MAX_TRANSITION_FRAMES);
  let total = 0;
  scenes.forEach((scene, i) => {
    total += scene.durationInFrames;
    if (i === 0) return;
    const half = Math.floor(Math.min(scenes[i - 1].durationInFrames, scene.durationInFrames) / 2);
    total -= Math.min(incomingOverlap(scene, i, tf), half);
  });
  return Math.max(1, total);
}

/** Keep only well-formed, ordered word timings. */
function cleanWords(words) {
  if (!Array.isArray(words)) return [];
  return words
    .filter(
      (w) =>
        w &&
        typeof w.text === "string" &&
        w.text.trim() &&
        Number.isFinite(w.startMs) &&
        Number.isFinite(w.endMs) &&
        w.startMs >= 0 &&
        w.endMs >= w.startMs,
    )
    .map((w) => ({ text: w.text, startMs: w.startMs, endMs: w.endMs }))
    .sort((a, b) => a.startMs - b.startMs);
}

/**
 * @param {{
 *   project: { title?: string, language?: string, settings?: object },
 *   lesson: { title?: string, storyboard: unknown },
 *   narration?: Array<{ sceneId: string, url?: string, durationMs?: number | null, words?: unknown[] }>,
 *   fps?: number,
 *   transitionFrames?: number,
 * }} input
 * @returns {{ ok: true, props: import("zod").infer<typeof VideoPropsSchema>,
 *   stats: { scenes: number, narrated: number, silent: string[] } }
 *   | { ok: false, reason: "invalid", message: string }}
 */
export function toVideoProps({ project, lesson, narration = [], fps, transitionFrames } = {}) {
  if (!project || !lesson) return { ok: false, reason: "invalid", message: "project and lesson are required" };

  const storyboard = StoryboardSchema.safeParse(lesson.storyboard);
  if (!storyboard.success) {
    return { ok: false, reason: "invalid", message: "lesson has no valid storyboard" };
  }

  const settings = resolveVideoSettings(project.settings);
  const rate = clampInt(Number.isFinite(fps) ? fps : settings.video.fps || DEFAULT_FPS, 1, 120);
  const overlap = clampInt(
    Number.isFinite(transitionFrames) ? transitionFrames : DEFAULT_TRANSITION_FRAMES,
    0,
    MAX_TRANSITION_FRAMES,
  );

  const bySceneId = new Map();
  for (const item of Array.isArray(narration) ? narration : []) {
    if (item && typeof item.sceneId === "string") bySceneId.set(item.sceneId, item);
  }

  const language = project.language === "en" ? "en" : "ar";
  const scenes = storyboard.data.scenes;
  const silent = [];
  let narrated = 0;

  const renderScenes = scenes.map((scene, index) => {
    const audio = bySceneId.get(scene.id);
    const durationMs =
      audio && Number.isFinite(audio.durationMs) && audio.durationMs > 0 ? audio.durationMs : null;
    const audioUrl = durationMs && typeof audio.url === "string" ? audio.url : "";
    if (audioUrl) narrated += 1;
    else silent.push(scene.id);
    return {
      ...scene,
      audioUrl,
      durationInFrames: sceneDurationInFrames({
        durationMs,
        durationHintSec: scene.durationHintSec,
        fps: rate,
        overlapIn: incomingOverlap(scene, index, overlap),
      }),
      // Word timings only mean something when the audio actually plays.
      words: audioUrl ? cleanWords(audio.words) : [],
    };
  });

  const title = (storyboard.data.title || lesson.title || project.title || "").slice(0, 200);

  const parsed = VideoPropsSchema.safeParse({
    title,
    language,
    direction: language === "ar" ? "rtl" : "ltr",
    brand: settings.brand,
    fps: rate,
    width: settings.video.width,
    height: settings.video.height,
    captions: settings.video.captions,
    transitionFrames: overlap,
    scenes: renderScenes,
  });
  if (!parsed.success) {
    return { ok: false, reason: "invalid", message: parsed.error.issues[0]?.message ?? "invalid props" };
  }
  return { ok: true, props: parsed.data, stats: { scenes: scenes.length, narrated, silent } };
}

/**
 * studio_media narration rows (snake_case, as selected from the DB) -> narration input of
 * toVideoProps. `signedUrls` maps storage_path -> URL; rows without a URL become silent but keep
 * their duration only when `keepTiming` is true.
 */
export function narrationFromMedia(rows, signedUrls = new Map(), { keepTiming = false } = {}) {
  // Several ready rows can exist for one scene after re-generation: keep the newest.
  const latest = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || row.kind !== "narration" || row.status !== "ready" || !row.scene_id) continue;
    const prev = latest.get(row.scene_id);
    const stamp = (r) => String(r.updated_at ?? r.created_at ?? "");
    if (!prev || stamp(row) > stamp(prev)) latest.set(row.scene_id, row);
  }
  const out = [];
  for (const row of latest.values()) {
    const url = row.storage_path ? signedUrls.get(row.storage_path) ?? "" : "";
    if (!url && !keepTiming) continue;
    const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
    const words = Array.isArray(meta.words) ? meta.words : Array.isArray(meta.alignment?.words) ? meta.alignment.words : [];
    out.push({ sceneId: row.scene_id, url, durationMs: row.duration_ms ?? null, words });
  }
  return out;
}

/** Safe filename for a downloaded lesson video. */
export function videoFileName(title, fallback = "lesson") {
  const base = String(title ?? "")
    .normalize("NFKC")
    .split("")
    .map((ch) => (ch.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(ch) ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${base || fallback}.mp4`;
}

/** Storage path of a rendered lesson video. First segment must be the project id (RLS). */
export function videoStoragePath(projectId, lessonId, jobId) {
  return `${projectId}/video/${lessonId}-${jobId}.mp4`;
}

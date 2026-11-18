/**
 * Pure timing math for the LessonVideo composition. No React / Remotion imports so it can be used
 * from server code (render jobs, buildVideoProps) and from tests without pulling the video engine.
 *
 * Model:
 *   - scenes play back to back in a TransitionSeries;
 *   - between scene i-1 and scene i there is an overlap of `overlaps[i-1]` frames, driven by the
 *     ENTERING scene's motion.transition ("none" => hard cut, 0 frames);
 *   - a scene's narration starts once its incoming transition is over (audioFrom), so two
 *     narrations never play at the same time as long as each scene is at least
 *     audio + transitionFrames long (see recommendedSceneFrames).
 */

export const DEFAULT_TRANSITION_FRAMES = 12;
export const MAX_TRANSITION_FRAMES = 30;
export const TRANSITION_TYPES = ["fade", "slide", "wipe", "none"];

function toInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

/** Scene length in frames, always an integer >= 1. */
export function sceneFrames(scene) {
  return Math.max(1, toInt(scene?.durationInFrames, 1));
}

/** The transition used when entering `scene` ("fade" when unspecified or unknown). */
export function transitionTypeOf(scene) {
  const type = scene?.motion?.transition;
  return TRANSITION_TYPES.includes(type) ? type : "fade";
}

/** Requested transition length, clamped to the schema range. */
export function requestedTransitionFrames(props) {
  const raw = props?.transitionFrames;
  const tf =
    raw === undefined || raw === null
      ? DEFAULT_TRANSITION_FRAMES
      : toInt(raw, DEFAULT_TRANSITION_FRAMES);
  return Math.min(MAX_TRANSITION_FRAMES, Math.max(0, tf));
}

/**
 * Overlap (in frames) of every boundary: result[i] is the overlap between scene i and scene i+1.
 * An overlap never exceeds half of either neighbour, so a scene with transitions on both sides
 * always keeps overlapIn + overlapOut <= its duration (Remotion requires this).
 */
export function transitionOverlaps(props) {
  const scenes = Array.isArray(props?.scenes) ? props.scenes : [];
  const tf = requestedTransitionFrames(props);
  const overlaps = [];
  for (let i = 1; i < scenes.length; i += 1) {
    if (tf === 0 || transitionTypeOf(scenes[i]) === "none") {
      overlaps.push(0);
      continue;
    }
    const limit = Math.min(
      Math.floor(sceneFrames(scenes[i - 1]) / 2),
      Math.floor(sceneFrames(scenes[i]) / 2),
    );
    overlaps.push(Math.max(0, Math.min(tf, limit)));
  }
  return overlaps;
}

/** Last spoken word end, in ms (0 when there are no word timings). */
export function speechEndMs(words) {
  if (!Array.isArray(words)) return 0;
  let end = 0;
  for (const w of words) {
    const e = Number(w?.endMs);
    if (Number.isFinite(e) && e > end) end = e;
  }
  return end;
}

/**
 * Absolute placement of every scene.
 * @returns {{ index:number, from:number, durationInFrames:number, overlapIn:number,
 *   overlapOut:number, audioFrom:number }[]}
 */
export function sceneTimeline(props) {
  const scenes = Array.isArray(props?.scenes) ? props.scenes : [];
  const fps = Math.max(1, toInt(props?.fps, 30));
  const overlaps = transitionOverlaps(props);
  const timeline = [];
  let from = 0;
  scenes.forEach((scene, index) => {
    const durationInFrames = sceneFrames(scene);
    const overlapIn = index > 0 ? overlaps[index - 1] : 0;
    const overlapOut = index < scenes.length - 1 ? overlaps[index] : 0;
    if (index > 0)
      from = from + timeline[index - 1].durationInFrames - overlapIn;

    // Narration starts after the incoming transition, unless that would push the known speech
    // past the end of the scene (then it starts as early as needed, never before frame 0).
    const speechFrames = Math.ceil((speechEndMs(scene?.words) / 1000) * fps);
    const latestStart = Math.max(0, durationInFrames - speechFrames);
    const audioFrom =
      speechFrames > 0 ? Math.min(overlapIn, latestStart) : overlapIn;

    timeline.push({
      index,
      from,
      durationInFrames,
      overlapIn,
      overlapOut,
      audioFrom,
    });
  });
  return timeline;
}

/** Total composition length: sum of scene durations minus the transition overlaps (>= 1). */
export function computeLessonVideoDuration(props) {
  const scenes = Array.isArray(props?.scenes) ? props.scenes : [];
  if (scenes.length === 0) return 1;
  const total = scenes.reduce((sum, s) => sum + sceneFrames(s), 0);
  const overlap = transitionOverlaps(props).reduce((sum, o) => sum + o, 0);
  return Math.max(1, total - overlap);
}

/**
 * Suggested scene length for a narration of `audioMs`: the audio, a short breathing tail and room
 * for the incoming transition (narration waits for it). Use this in buildVideoProps.
 */
export function recommendedSceneFrames({
  audioMs = 0,
  fps = 30,
  transitionFrames = DEFAULT_TRANSITION_FRAMES,
  tailMs = 450,
  minSec = 2.5,
} = {}) {
  const safeFps = Math.max(1, toInt(fps, 30));
  const tf = Math.min(
    MAX_TRANSITION_FRAMES,
    Math.max(0, toInt(transitionFrames, DEFAULT_TRANSITION_FRAMES)),
  );
  const audio = Math.max(0, Number(audioMs) || 0);
  const frames = Math.ceil(((audio + tailMs) / 1000) * safeFps) + tf;
  return Math.max(Math.ceil(minSec * safeFps), frames);
}

/** Index of the scene that owns `frame` (the latest scene that has started). */
export function sceneIndexAt(timeline, frame) {
  let found = 0;
  for (const item of timeline) {
    if (item.from <= frame) found = item.index;
    else break;
  }
  return found;
}

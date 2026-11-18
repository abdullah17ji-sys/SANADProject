/**
 * JSX-free entry for server code and tests: total frames and composition metadata for a
 * VideoProps object. (LessonVideo.js re-exports lessonVideoDuration, but importing it pulls the
 * whole React/Remotion scene tree; prefer this module outside the renderer.)
 */
import { computeLessonVideoDuration } from "./lib/timing.js";

export {
  recommendedSceneFrames,
  sceneTimeline,
  transitionOverlaps,
} from "./lib/timing.js";

/** Total frames: sum of scene durations minus transition overlaps (>= 1). */
export function lessonVideoDuration(props) {
  return computeLessonVideoDuration(props);
}

/** calculateMetadata for <Composition id="LessonVideo">: size, fps and length from the props. */
export function calculateLessonMetadata({ props }) {
  const int = (v, fallback) =>
    Number.isFinite(Number(v)) && Number(v) > 0
      ? Math.round(Number(v))
      : fallback;
  return {
    durationInFrames: lessonVideoDuration(props),
    fps: int(props?.fps, 30),
    width: int(props?.width, 1920),
    height: int(props?.height, 1080),
  };
}

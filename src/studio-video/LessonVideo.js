import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Easing,
  Html5Audio,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { VideoContext } from "./components/context.js";
import { Captions, LowerThird, ProgressBar } from "./components/Overlays.js";
import { Stage } from "./components/Stage.js";
import { lessonVideoDuration } from "./duration.js";
import { ensureFonts } from "./fonts.js";
import { videoLabels } from "./labels.js";
import { stripAudioTags } from "../lib/elevenlabs/audio-tags.js";
import { groupCaptionPhrases, synthesizeWordTimings } from "./lib/captions.js";
import { normalizeVideoProps } from "./lib/props.js";
import { effectiveSceneType } from "./lib/scene-utils.js";
import {
  computeLessonVideoDuration,
  sceneIndexAt,
  sceneTimeline,
  transitionTypeOf,
} from "./lib/timing.js";
import { SceneRenderer } from "./scenes/index.js";
import { buildTheme } from "./theme.js";

ensureFonts();

/**
 * Total frames of the LessonVideo composition for these props: the sum of scene durations minus
 * the transition overlaps. Pure (also exported JSX-free from ./duration.js for server code).
 */
export { lessonVideoDuration };

const NO_LOWER_THIRD = new Set(["title", "outro"]);

function presentationFor(type, rtl) {
  if (type === "slide")
    return slide({ direction: rtl ? "from-left" : "from-right" });
  if (type === "wipe")
    return wipe({ direction: rtl ? "from-right" : "from-left" });
  return fade();
}

/** Lower-third visibility at `frame`, cross-fading during scene transitions. */
function lowerThirdVisibility(timeline, types, frame) {
  if (timeline.length === 0) return 0;
  const i = sceneIndexAt(timeline, frame);
  const visible = (k) => (NO_LOWER_THIRD.has(types[k]) ? 0 : 1);
  const now = visible(i);
  const item = timeline[i];
  if (i === 0 || item.overlapIn === 0) return now;
  const p = Math.min(1, Math.max(0, (frame - item.from) / item.overlapIn));
  return visible(i - 1) + (now - visible(i - 1)) * p;
}

function Overlays({ timeline, types, tracks, total, showCaptions }) {
  const frame = useCurrentFrame();
  const visibility = lowerThirdVisibility(timeline, types, frame);
  return (
    <Stage>
      {showCaptions ? <Captions tracks={tracks} /> : null}
      <LowerThird visibility={visibility} />
      <ProgressBar totalFrames={total} />
    </Stage>
  );
}

/**
 * The lesson explainer video. Props: VideoPropsSchema (src/lib/studio/schemas.js).
 * Scenes play in a TransitionSeries (transition = the entering scene's motion.transition), each
 * with its narration; captions, lower third and progress bar are drawn on top.
 */
export function LessonVideo(rawProps) {
  const { fps } = useVideoConfig();
  const props = useMemo(() => normalizeVideoProps(rawProps), [rawProps]);
  const theme = useMemo(
    () =>
      buildTheme(props.brand, {
        language: props.language,
        direction: props.direction,
      }),
    [props],
  );
  const labels = useMemo(() => videoLabels(props.language), [props.language]);
  const timeline = useMemo(() => sceneTimeline(props), [props]);
  const total = useMemo(() => computeLessonVideoDuration(props), [props]);
  const types = useMemo(() => props.scenes.map(effectiveSceneType), [props]);

  const tracks = useMemo(
    () =>
      props.scenes.map((scene, i) => {
        const t = timeline[i];
        // Real alignment when we have it. A silent preview (no audio yet) gets a synthetic reading
        // pace; real audio without alignment gets no captions rather than out-of-sync ones.
        let words = scene.words ?? [];
        if (words.length === 0 && !scene.audioUrl) {
          const spokenMs =
            ((t.durationInFrames - t.audioFrom - t.overlapOut) / fps) * 1000 -
            400;
          words = synthesizeWordTimings(stripAudioTags(scene.narration), Math.max(0, spokenMs));
        }
        return {
          from: t.from,
          durationInFrames: t.durationInFrames,
          audioFrom: t.audioFrom,
          phrases: groupCaptionPhrases(words),
        };
      }),
    [props, timeline, fps],
  );

  const context = useMemo(
    () => ({ props, theme, labels }),
    [props, theme, labels],
  );

  const series = [];
  props.scenes.forEach((scene, i) => {
    const t = timeline[i];
    if (i > 0 && t.overlapIn > 0) {
      series.push(
        <TransitionSeries.Transition
          key={`t-${scene.id}-${i}`}
          presentation={presentationFor(transitionTypeOf(scene), theme.rtl)}
          timing={linearTiming({
            durationInFrames: t.overlapIn,
            easing: Easing.inOut(Easing.cubic),
          })}
        />,
      );
    }
    series.push(
      <TransitionSeries.Sequence
        key={`s-${scene.id}-${i}`}
        durationInFrames={t.durationInFrames}
        premountFor={Math.round(fps)}
        name={`${i + 1}. ${scene.type}`}
      >
        <SceneRenderer scene={scene} timing={t} />
        {scene.audioUrl ? (
          <Sequence from={t.audioFrom} layout="none" name="narration">
            <Html5Audio
              src={scene.audioUrl}
              onError={(err) => {
                // A missing narration file must not abort the whole render.
                console.warn(
                  `[LessonVideo] narration failed for scene ${scene.id}:`,
                  err?.message ?? err,
                );
              }}
            />
          </Sequence>
        ) : null}
      </TransitionSeries.Sequence>,
    );
  });

  return (
    <VideoContext.Provider value={context}>
      <AbsoluteFill style={{ backgroundColor: theme.colors.bg }}>
        <TransitionSeries>{series}</TransitionSeries>
        <Overlays
          timeline={timeline}
          types={types}
          tracks={tracks}
          total={total}
          showCaptions={props.captions !== false}
        />
      </AbsoluteFill>
    </VideoContext.Provider>
  );
}

"use client";

import { Player } from "@remotion/player";
import { AlertTriangle } from "lucide-react";
import { LessonVideo, lessonVideoDuration } from "@/studio-video/LessonVideo";
import { totalDurationInFrames } from "@/lib/studio/video/props";

/** Frames of the composition: the motion-graphics contract first, our own formula as fallback. */
function durationOf(props) {
  try {
    const frames = lessonVideoDuration(props);
    if (Number.isFinite(frames) && frames > 0) return Math.round(frames);
  } catch {
    // fall through to our own formula
  }
  return totalDurationInFrames(props);
}

/**
 * In-page Remotion preview of a lesson. Browser only: load it with
 * next/dynamic(..., { ssr: false }) (see players.js).
 *
 * The player chrome is kept LTR (the timeline always runs left -> right, like every video
 * player); the composition itself lays out its content from props.direction.
 *
 * @param {{ props: object, label: string, errorLabel: string }} props
 */
export default function LessonPlayer({ props, label, errorLabel }) {
  const durationInFrames = durationOf(props);

  const width = props.width || 1920;
  const height = props.height || 1080;

  return (
    <div
      dir="ltr"
      aria-label={label}
      className="overflow-hidden rounded-[1.5rem] border border-border bg-ink shadow-soft"
    >
      <Player
        component={LessonVideo}
        inputProps={props}
        durationInFrames={durationInFrames}
        fps={props.fps || 30}
        compositionWidth={width}
        compositionHeight={height}
        controls
        allowFullscreen
        clickToPlay
        doubleClickToFullscreen
        spaceKeyToPlayOrPause
        showVolumeControls
        style={{ width: "100%", aspectRatio: `${width} / ${height}` }}
        errorFallback={({ error }) => (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-ink p-6 text-center text-paper">
            <AlertTriangle className="h-8 w-8 text-warm-300" aria-hidden="true" />
            <p className="text-lg font-semibold">{errorLabel}</p>
            <p className="max-w-md text-sm opacity-70">{String(error?.message ?? "")}</p>
          </div>
        )}
      />
    </div>
  );
}

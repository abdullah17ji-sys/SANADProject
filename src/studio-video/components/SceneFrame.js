import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { zoomScale } from "../lib/motion.js";
import { cueFrames } from "../lib/layout.js";
import { Background } from "./Background.js";
import { Stage } from "./Stage.js";

/**
 * Common scene chrome: branded background (continuous with neighbours) + design stage, plus the
 * scene-wide "zoom" emphasis.
 */
export function SceneFrame({ scene, timing, variant = "default", children }) {
  const frame = useCurrentFrame();
  const zoom =
    scene?.motion?.emphasis === "zoom"
      ? zoomScale(frame, timing.durationInFrames, 0.06)
      : 1;
  return (
    <AbsoluteFill>
      <Background from={timing.from} variant={variant} />
      <Stage>
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `scale(${zoom})`,
            transformOrigin: "50% 45%",
          }}
        >
          {children}
        </div>
      </Stage>
    </AbsoluteFill>
  );
}

/** First frame where scene content starts animating (mid incoming transition). */
export function contentStart(timing) {
  return Math.max(3, Math.round(timing.overlapIn * 0.55));
}

/** Last frame by which list items should all be visible (leaves time to read the last one). */
export function revealEnd(timing, fps) {
  const end =
    timing.durationInFrames - timing.overlapOut - Math.round(fps * 1.4);
  return Math.max(contentStart(timing) + 10, end);
}

/** Appearance frames for list items, synced to the narration when possible. */
export function useItemCues(
  texts,
  scene,
  timing,
  { startOffset = 14, minGap = 8 } = {},
) {
  const { fps } = useVideoConfig();
  const start = contentStart(timing) + startOffset;
  const end = Math.max(
    start,
    Math.min(revealEnd(timing, fps), start + texts.length * fps * 6),
  );
  return cueFrames(texts, scene.words ?? [], {
    fps,
    audioFrom: timing.audioFrom,
    start,
    end,
    minGap,
  });
}

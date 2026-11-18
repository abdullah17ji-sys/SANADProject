import React from "react";
import {
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";
import { useVideo } from "../components/context.js";
import { SceneFrame, useItemCues } from "../components/SceneFrame.js";
import {
  SceneHeading,
  contentTopBelowHeading,
} from "../components/SceneHeading.js";
import { alpha } from "../lib/color.js";
import { timelineLayout } from "../lib/layout.js";
import { pulseScale } from "../lib/motion.js";
import { sceneItems } from "../lib/scene-utils.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";

const DOT = 64;

/** Ordered steps along a line that draws itself from the start side; each step lands on cue. */
export function TimelineScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, labels } = useVideo();
  const c = theme.colors;
  const emphasis = scene.motion?.emphasis ?? "none";

  const items = sceneItems(scene).slice(0, 8);
  const hasHeading = Boolean(scene.heading);
  const top = contentTopBelowHeading(scene.heading, theme, {
    maxLines: 2,
    maxSize: 62,
    eyebrow: !hasHeading,
    gap: 30,
  });
  const height = SAFE.bottom - top;
  const width = SAFE.width;
  const { steps, labelWidth, alternate } = timelineLayout(items.length, width, {
    rtl: theme.rtl,
  });
  const lineY = alternate ? height / 2 : height * 0.3;
  const cues = useItemCues(
    items.map((i) => `${i.label} ${i.detail}`),
    scene,
    timing,
    { startOffset: 16, minGap: 12 },
  );

  // Line length follows the steps: reaches step i exactly at its cue.
  const inputs = [cues[0] - 14, ...cues, cues[cues.length - 1] + 24];
  const outputs = [0, ...steps.map((s) => s.distance), width];
  const lineLen = interpolate(frame, inputs, outputs, {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.quad),
  });

  const labelBoxHeight = alternate
    ? lineY - DOT / 2 - 30
    : height - lineY - DOT / 2 - 30;
  const labelSize = Math.min(
    36,
    ...items.map((it) =>
      fitFontSize(it.label, {
        maxWidth: labelWidth,
        maxLines: 2,
        maxSize: 36,
        minSize: 22,
        lineHeight: 1.25,
      }),
    ),
  );
  const detailSize = Math.min(
    26,
    ...items
      .filter((it) => it.detail)
      .map((it) =>
        fitFontSize(it.detail, {
          maxWidth: labelWidth,
          maxLines: 3,
          maxSize: 26,
          minSize: 18,
          lineHeight: 1.4,
        }),
      ),
  );

  let latest = -1;
  cues.forEach((cue, i) => {
    if (frame >= cue) latest = i;
  });

  return (
    <SceneFrame scene={scene} timing={timing}>
      <div
        style={{
          position: "absolute",
          insetInlineStart: SAFE.x,
          top: SAFE.top + 10,
          width: SAFE.width,
        }}
      >
        <SceneHeading
          scene={scene}
          timing={timing}
          text={scene.heading}
          eyebrow={hasHeading ? null : labels.timeline}
          maxLines={2}
          maxSize={62}
        />
      </div>

      <div style={{ position: "absolute", left: SAFE.x, top, width, height }}>
        {/* Track + animated progress */}
        <div
          style={{
            position: "absolute",
            left: 0,
            width,
            top: lineY - 4,
            height: 8,
            borderRadius: 4,
            background: alpha(c.primary, 0.12),
          }}
        />
        <div
          style={{
            position: "absolute",
            top: lineY - 4,
            height: 8,
            borderRadius: 4,
            width: lineLen,
            left: theme.rtl ? width - lineLen : 0,
            background: `linear-gradient(${theme.rtl ? "270deg" : "90deg"}, ${c.primary}, ${c.accent})`,
          }}
        />

        {items.map((item, i) => {
          const s = steps[i];
          const p = spring({
            frame: frame - cues[i],
            fps,
            config: { damping: 12, mass: 0.6 },
          });
          const textIn = spring({
            frame: frame - cues[i] - 4,
            fps,
            config: { damping: 200 },
          });
          const isLatest = i === latest;
          const pulse =
            emphasis === "pulse" && isLatest
              ? pulseScale(frame, fps, cues[i] + 12, 0.08)
              : 1;
          const above = s.above;
          return (
            <React.Fragment key={i}>
              <div
                style={{
                  position: "absolute",
                  left: s.x - DOT / 2,
                  top: lineY - DOT / 2,
                  width: DOT,
                  height: DOT,
                  borderRadius: 999,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: frame >= cues[i] ? c.primary : c.surfaceStrong,
                  color: c.onPrimary,
                  border: `5px solid ${emphasis === "highlight" && isLatest ? c.accent : c.bg}`,
                  boxShadow: `0 0 0 ${isLatest ? 10 : 0}px ${alpha(c.accent, 0.25)}`,
                  fontWeight: 800,
                  fontSize: 26,
                  transform: `scale(${Math.max(0, p) * pulse})`,
                }}
              >
                {i + 1}
              </div>
              <div
                style={{
                  position: "absolute",
                  left: s.x - labelWidth / 2,
                  width: labelWidth,
                  height: labelBoxHeight,
                  ...(above
                    ? { top: lineY - DOT / 2 - 26 - labelBoxHeight }
                    : { top: lineY + DOT / 2 + 26 }),
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: above ? "flex-end" : "flex-start",
                  alignItems: "center",
                  textAlign: "center",
                  gap: 10,
                  opacity: textIn,
                  transform: `translateY(${(1 - textIn) * (above ? -16 : 16)}px)`,
                }}
              >
                <div
                  style={{
                    fontSize: labelSize,
                    fontWeight: 700,
                    lineHeight: 1.25,
                    color: c.text,
                    ...clampStyle(2),
                  }}
                >
                  {item.label}
                </div>
                {item.detail ? (
                  <div
                    style={{
                      fontSize: detailSize,
                      lineHeight: 1.4,
                      color: c.textMuted,
                      ...clampStyle(3),
                    }}
                  >
                    {item.detail}
                  </div>
                ) : null}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </SceneFrame>
  );
}

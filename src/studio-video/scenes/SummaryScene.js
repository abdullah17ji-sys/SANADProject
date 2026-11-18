import React from "react";
import {
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";
import { evolvePath } from "@remotion/paths";
import { useVideo } from "../components/context.js";
import { SceneFrame, useItemCues } from "../components/SceneFrame.js";
import {
  SceneHeading,
  contentTopBelowHeading,
} from "../components/SceneHeading.js";
import { alpha } from "../lib/color.js";
import { enterStyle, pulseScale } from "../lib/motion.js";
import { sceneItems } from "../lib/scene-utils.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";

const CHECK_PATH = "M 9 17 L 15 23 L 27 11";

/** Recap checklist: each takeaway appears and gets ticked as it is mentioned. */
export function SummaryScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, labels } = useVideo();
  const c = theme.colors;
  const enter = scene.motion?.enter ?? "fade";
  const emphasis = scene.motion?.emphasis ?? "none";

  const items = sceneItems(scene, { prefer: "bullets" }).slice(0, 8);
  const heading = scene.heading || labels.keyTakeaways;
  const top = contentTopBelowHeading(heading, theme, {
    maxLines: 2,
    maxSize: 68,
    gap: 40,
  });
  const height = SAFE.bottom - top;
  const columns = items.length > 4 ? 2 : 1;
  const rows = Math.ceil(items.length / columns);
  const colGap = 48;
  const rowGap = rows > 3 ? 18 : 26;
  const itemWidth = (SAFE.width - colGap * (columns - 1)) / columns;
  const itemHeight = Math.min(
    140,
    (height - rowGap * (rows - 1)) / Math.max(1, rows),
  );
  const textSize = Math.min(
    columns === 1 ? 42 : 34,
    ...items.map((it) =>
      fitFontSize(it.detail ? `${it.label} ${it.detail}` : it.label, {
        maxWidth: itemWidth - 150,
        maxLines: 2,
        maxHeight: itemHeight - 30,
        maxSize: columns === 1 ? 42 : 34,
        minSize: 20,
        lineHeight: 1.3,
      }),
    ),
  );
  const cues = useItemCues(
    items.map((i) => i.label),
    scene,
    timing,
  );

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
          text={heading}
          maxLines={2}
          maxSize={68}
        />
      </div>
      <div
        style={{
          position: "absolute",
          insetInlineStart: SAFE.x,
          top,
          width: SAFE.width,
          height,
          display: "grid",
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
          gridAutoFlow: "column",
          gridTemplateRows: `repeat(${rows}, ${itemHeight}px)`,
          columnGap: colGap,
          rowGap,
          alignContent: "center",
        }}
      >
        {items.map((item, i) => {
          const p = spring({
            frame: frame - cues[i],
            fps,
            config: { damping: 200 },
          });
          const tick = interpolate(frame, [cues[i] + 8, cues[i] + 22], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.out(Easing.cubic),
          });
          const fill = spring({
            frame: frame - cues[i] - 4,
            fps,
            config: { damping: 12, mass: 0.5 },
          });
          const check = evolvePath(tick, CHECK_PATH);
          const pulse =
            emphasis === "pulse"
              ? pulseScale(frame, fps, cues[i] + 22, 0.05)
              : 1;
          return (
            <div
              key={i}
              style={{
                ...enterStyle(enter === "typewriter" ? "fade" : enter, p, {
                  rtl: theme.rtl,
                  distance: 40,
                }),
                display: "flex",
                alignItems: "center",
                gap: 28,
                paddingInline: 30,
                borderRadius: 28,
                background: c.surfaceStrong,
                border: `1.5px solid ${c.border}`,
                boxShadow: tick >= 1 ? c.shadow : "none",
              }}
            >
              <svg
                width={64}
                height={64}
                viewBox="0 0 36 36"
                style={{ flexShrink: 0, transform: `scale(${pulse})` }}
              >
                <circle cx={18} cy={18} r={16} fill={alpha(c.primary, 0.1)} />
                <circle
                  cx={18}
                  cy={18}
                  r={16 * Math.min(1, Math.max(0, fill))}
                  fill={emphasis === "highlight" ? c.accent : c.primary}
                />
                <path
                  d={CHECK_PATH}
                  fill="none"
                  stroke={emphasis === "highlight" ? c.onAccent : c.onPrimary}
                  strokeWidth={3.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={check.strokeDasharray}
                  strokeDashoffset={check.strokeDashoffset}
                />
              </svg>
              <div
                style={{
                  fontSize: textSize,
                  lineHeight: 1.3,
                  color: c.text,
                  ...clampStyle(2),
                }}
              >
                <span style={{ fontWeight: 700 }}>{item.label}</span>
                {item.detail ? (
                  <span
                    style={{ fontWeight: 400, color: c.textMuted }}
                  >{` — ${item.detail}`}</span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </SceneFrame>
  );
}

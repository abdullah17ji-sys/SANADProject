import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useVideo } from "../components/context.js";
import {
  SceneFrame,
  contentStart,
  useItemCues,
} from "../components/SceneFrame.js";
import {
  SceneHeading,
  contentTopBelowHeading,
} from "../components/SceneHeading.js";
import { alpha } from "../lib/color.js";
import { pulseScale } from "../lib/motion.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";

const GAP = 120;

/** Two columns sliding in from opposite sides with a "vs" badge; points follow the narration. */
export function ComparisonScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, labels } = useVideo();
  const c = theme.colors;
  const start = contentStart(timing);
  const emphasis = scene.motion?.emphasis ?? "none";

  const columns = [scene.left, scene.right].map((col) => ({
    title: String(col?.title ?? "").trim(),
    points: (col?.points ?? []).filter((p) => String(p).trim()).slice(0, 5),
  }));
  const hasHeading = Boolean(scene.heading);
  const top = contentTopBelowHeading(scene.heading, theme, {
    maxLines: 2,
    maxSize: 62,
    eyebrow: !hasHeading,
    gap: 36,
  });
  const height = SAFE.bottom - top;
  const colWidth = (SAFE.width - GAP) / 2;

  // Cue every point in narration order: all left points, then all right points.
  const flat = [...columns[0].points, ...columns[1].points];
  const cues = useItemCues(flat, scene, timing, { startOffset: 26 });
  const maxPoints = Math.max(
    1,
    columns[0].points.length,
    columns[1].points.length,
  );
  const pointHeight = (height - 150) / maxPoints;
  const pointSize = Math.min(
    34,
    ...flat.map((p) =>
      fitFontSize(p, {
        maxWidth: colWidth - 130,
        maxLines: 2,
        maxHeight: pointHeight - 18,
        maxSize: 34,
        minSize: 20,
        lineHeight: 1.3,
      }),
    ),
  );

  let latest = -1;
  cues.forEach((cue, i) => {
    if (frame >= cue) latest = i;
  });

  const vs = spring({
    frame: frame - start - 14,
    fps,
    config: { damping: 10, mass: 0.6 },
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
          eyebrow={hasHeading ? null : labels.comparison}
          maxLines={2}
          maxSize={62}
        />
      </div>

      <div
        style={{
          position: "absolute",
          insetInlineStart: SAFE.x,
          top,
          width: SAFE.width,
          height,
          display: "flex",
          gap: GAP,
        }}
      >
        {columns.map((col, side) => {
          const p = spring({
            frame: frame - start - side * 6,
            fps,
            config: { damping: 200 },
          });
          // First column comes from the start side, second from the end side.
          const dir = (side === 0 ? -1 : 1) * (theme.rtl ? -1 : 1);
          const tone = side === 0 ? c.primary : c.accent;
          const onTone = side === 0 ? c.onPrimary : c.onAccent;
          const offset = side === 0 ? 0 : columns[0].points.length;
          const titleSize = fitFontSize(col.title, {
            maxWidth: colWidth - 80,
            maxLines: 1,
            maxSize: 40,
            minSize: 24,
          });
          return (
            <div
              key={side}
              style={{
                width: colWidth,
                height: "100%",
                borderRadius: 40,
                background: c.surfaceStrong,
                border: `1.5px solid ${c.border}`,
                boxShadow: c.shadow,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                opacity: Math.min(1, p * 1.4),
                transform: `translateX(${dir * (1 - p) * 220}px)`,
              }}
            >
              <div
                style={{
                  height: 110,
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  paddingInline: 40,
                  background: tone,
                  color: onTone,
                }}
              >
                <div
                  style={{
                    fontSize: titleSize,
                    fontWeight: 800,
                    fontFamily: theme.fonts.display,
                    ...clampStyle(1),
                  }}
                >
                  {col.title}
                </div>
              </div>
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  gap: 6,
                  padding: "20px 40px",
                }}
              >
                {col.points.map((point, i) => {
                  const cue = cues[offset + i];
                  const q = spring({
                    frame: frame - cue,
                    fps,
                    config: { damping: 200 },
                  });
                  const isLatest = offset + i === latest;
                  const pulse =
                    emphasis === "pulse" && isLatest
                      ? pulseScale(frame, fps, cue + 12, 0.02)
                      : 1;
                  return (
                    <div
                      key={i}
                      style={{
                        minHeight: Math.min(pointHeight, 120),
                        display: "flex",
                        alignItems: "center",
                        gap: 22,
                        opacity: q,
                        transform: `translateY(${(1 - q) * 18}px) scale(${pulse})`,
                      }}
                    >
                      <span
                        style={{
                          flexShrink: 0,
                          width: 22,
                          height: 22,
                          borderRadius: 8,
                          background:
                            emphasis === "highlight" && isLatest
                              ? c.accent
                              : alpha(tone, 0.85),
                          transform: "rotate(45deg)",
                        }}
                      />
                      <span
                        style={{
                          fontSize: pointSize,
                          fontWeight: 600,
                          lineHeight: 1.3,
                          color: c.text,
                          ...clampStyle(2),
                        }}
                      >
                        {point}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{
          position: "absolute",
          left: 960 - 62,
          top: top + height / 2 - 62,
          width: 124,
          height: 124,
          borderRadius: 999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: c.text,
          color: c.bg,
          fontWeight: 800,
          fontSize: labels.versus.length > 3 ? 28 : 40,
          fontFamily: theme.fonts.display,
          border: `8px solid ${c.bg}`,
          transform: `scale(${vs}) rotate(${(1 - vs) * 90}deg)`,
          textTransform: theme.language === "ar" ? "none" : "uppercase",
        }}
      >
        {labels.versus}
      </div>
    </SceneFrame>
  );
}

import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useVideo } from "../components/context.js";
import { IconOrb } from "../components/IconOrb.js";
import { Typewriter } from "../components/primitives.js";
import { SceneFrame, useItemCues } from "../components/SceneFrame.js";
import {
  SceneHeading,
  contentTopBelowHeading,
} from "../components/SceneHeading.js";
import { alpha } from "../lib/color.js";
import { enterStyle, pulseScale } from "../lib/motion.js";
import { badgeNumber, sceneItems } from "../lib/scene-utils.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";

/** Heading + up to 6 points, each revealed when the narration reaches it; the newest is in focus. */
export function BulletsScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme } = useVideo();
  const c = theme.colors;
  const items = sceneItems(scene, { prefer: "bullets" }).slice(0, 6);
  const texts = items.map((i) => i.label);
  const cues = useItemCues(texts, scene, timing);
  const enter = scene.motion?.enter ?? "fade";
  const emphasis = scene.motion?.emphasis ?? "none";

  const hasHeading = Boolean(scene.heading);
  // The icon orb gives way to the text when the list is long.
  const hasIcon = Boolean(scene.icon) && items.length <= 4;
  const listTop = contentTopBelowHeading(scene.heading, theme, {
    width: SAFE.width - (hasIcon ? 420 : 0),
    maxLines: 2,
    maxSize: 68,
  });
  const listHeight = SAFE.bottom - listTop;
  const gap = items.length > 4 ? 16 : 22;
  const rowHeight = Math.min(
    150,
    (listHeight - gap * (items.length - 1)) / Math.max(1, items.length),
  );
  const textWidth = SAFE.width - (hasIcon ? 420 : 0) - 150;
  const baseSize = items.length <= 3 ? 46 : items.length <= 4 ? 42 : 36;
  const fontSize = Math.min(
    ...texts.map((t) =>
      fitFontSize(t, {
        maxWidth: textWidth,
        maxLines: 2,
        maxHeight: rowHeight - 28,
        maxSize: baseSize,
        minSize: 24,
        lineHeight: 1.3,
      }),
    ),
  );

  let active = -1;
  cues.forEach((cue, i) => {
    if (frame >= cue) active = i;
  });

  return (
    <SceneFrame scene={scene} timing={timing}>
      <div
        style={{
          position: "absolute",
          insetInlineStart: SAFE.x,
          top: SAFE.top + 10,
          width: SAFE.width - (hasIcon ? 420 : 0),
        }}
      >
        <SceneHeading
          scene={scene}
          timing={timing}
          text={scene.heading}
          width={SAFE.width - (hasIcon ? 420 : 0)}
          maxLines={2}
          maxSize={68}
        />
      </div>

      {hasIcon ? (
        <IconOrb
          name={scene.icon}
          timing={timing}
          pulse={emphasis === "pulse"}
        />
      ) : null}

      <div
        style={{
          position: "absolute",
          insetInlineStart: SAFE.x,
          top: listTop,
          width: SAFE.width - (hasIcon ? 420 : 0),
          height: listHeight,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap,
        }}
      >
        {items.map((item, i) => {
          const p = spring({
            frame: frame - cues[i],
            fps,
            config: { damping: 200 },
          });
          const focus = i === active;
          const dim =
            active > i
              ? interpolate(
                  frame - (cues[i + 1] ?? frame),
                  [0, 12],
                  [1, 0.62],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
                )
              : 1;
          const scale =
            focus && emphasis === "pulse"
              ? pulseScale(frame, fps, cues[i] + 15, 0.015)
              : 1;
          return (
            <div
              key={i}
              style={{
                ...enterStyle(enter === "typewriter" ? "fade" : enter, p, {
                  rtl: theme.rtl,
                  distance: 46,
                }),
                height: rowHeight,
                display: "flex",
                alignItems: "center",
                gap: 28,
                paddingInline: 28,
                borderRadius: 30,
                background: focus
                  ? c.surfaceStrong
                  : alpha(c.surfaceStrong, theme.dark ? 0.35 : 0.55),
                border: `1.5px solid ${focus ? alpha(c.primary, 0.35) : c.border}`,
                boxShadow: focus ? c.shadow : "none",
                opacity: Math.min(1, p) * dim,
                scale: String(scale),
                position: "relative",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  insetInlineStart: 0,
                  top: 0,
                  bottom: 0,
                  width: 8,
                  background: c.accent,
                  transform: `scaleY(${focus ? 1 : 0})`,
                }}
              />
              <div
                style={{
                  flexShrink: 0,
                  width: 64,
                  height: 64,
                  borderRadius: 20,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: focus ? c.primary : c.primarySoft,
                  color: focus ? c.onPrimary : c.primaryInk,
                  fontWeight: 800,
                  fontSize: 26,
                  fontFamily: theme.fonts.display,
                }}
              >
                {badgeNumber(i + 1)}
              </div>
              <div
                style={{
                  fontSize,
                  lineHeight: 1.3,
                  fontWeight: 600,
                  color: c.text,
                  ...clampStyle(2),
                }}
              >
                {enter === "typewriter" ? (
                  <Typewriter
                    text={item.label}
                    start={cues[i]}
                    durationInFrames={Math.min(40, 8 + item.label.length / 2)}
                  />
                ) : (
                  item.label
                )}
              </div>
            </div>
          );
        })}
      </div>
    </SceneFrame>
  );
}

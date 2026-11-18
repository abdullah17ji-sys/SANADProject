import React from "react";
import {
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";
import { useVideo } from "../components/context.js";
import { Eyebrow, Highlight } from "../components/primitives.js";
import { SceneFrame, contentStart } from "../components/SceneFrame.js";
import { alpha } from "../lib/color.js";
import { pulseScale } from "../lib/motion.js";
import { decimalsOf, formatNumber, statParts } from "../lib/scene-utils.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";

const RING = 420;

/** Big number counting up. Percentages (0-100%) also fill a progress ring. */
export function StatScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, labels } = useVideo();
  const c = theme.colors;
  const start = contentStart(timing);
  const emphasis = scene.motion?.emphasis ?? "none";

  const stat = scene.stat ?? { value: 0, prefix: "", suffix: "", label: "" };
  const value = Number(stat.value) || 0;
  const decimals = decimalsOf(value);
  const isPercent = /%|٪/.test(stat.suffix ?? "") && value >= 0 && value <= 100;

  const countStart = start + 10;
  const countFrames = Math.round(fps * 1.6);
  const progress = interpolate(
    frame,
    [countStart, countStart + countFrames],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    },
  );
  const shown = statParts(
    stat,
    formatNumber(value * progress, theme.language, decimals),
  );
  const ringNumber = formatNumber(value * progress, theme.language, decimals);
  const finalParts = statParts(
    stat,
    formatNumber(value, theme.language, decimals),
  );
  const finalText = [finalParts.before, finalParts.number, finalParts.after]
    .filter(Boolean)
    .join(" ");

  const numberWidth = isPercent ? SAFE.width - RING - 140 : SAFE.width - 200;
  const numberSize = fitFontSize(finalText, {
    maxWidth: numberWidth,
    maxLines: 1,
    maxSize: 240,
    minSize: 80,
    lineHeight: 1,
    weightFactor: 1.1,
  });
  const labelSize = fitFontSize(stat.label, {
    maxWidth: numberWidth,
    maxLines: isPercent ? 3 : 2,
    maxSize: isPercent ? 68 : 52,
    minSize: 30,
    lineHeight: theme.lineHeight,
  });
  const bodySize = fitFontSize(scene.body, {
    maxWidth: numberWidth,
    maxLines: 3,
    maxSize: 32,
    minSize: 24,
    lineHeight: theme.bodyLineHeight,
  });

  const pop = spring({
    frame: frame - start,
    fps,
    config: { damping: 12, mass: 0.7 },
  });
  const labelIn = spring({
    frame: frame - countStart - countFrames * 0.5,
    fps,
    config: { damping: 200 },
  });
  const settle =
    emphasis === "pulse"
      ? pulseScale(frame, fps, countStart + countFrames, 0.04)
      : 1;
  const landed = spring({
    frame: frame - countStart - countFrames,
    fps,
    config: { damping: 10, mass: 0.6 },
  });
  const landScale = 1 + 0.06 * Math.sin(Math.min(1, landed) * Math.PI);

  const textBlock = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 22,
        alignItems: isPercent ? "flex-start" : "center",
        textAlign: isPercent ? "start" : "center",
        maxWidth: numberWidth,
      }}
    >
      <Eyebrow delay={start}>{scene.heading || labels.byTheNumbers}</Eyebrow>
      {isPercent ? null : (
        <div
          dir={theme.direction}
          style={{
            fontFamily: theme.fonts.display,
            fontWeight: 800,
            fontSize: numberSize,
            lineHeight: 1.05,
            letterSpacing: theme.tracking(-0.03),
            color: c.primaryInk,
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
            transform: `scale(${(0.7 + 0.3 * Math.min(1, pop)) * settle * landScale})`,
            transformOrigin: isPercent
              ? theme.rtl
                ? "right center"
                : "left center"
              : "center",
            opacity: Math.min(1, pop * 1.5),
            unicodeBidi: "isolate",
          }}
        >
          {shown.before ? <span>{shown.before} </span> : null}
          <bdi dir="ltr">{shown.number}</bdi>
          {shown.after ? <span> {shown.after}</span> : null}
        </div>
      )}
      {stat.label ? (
        <div
          style={{
            fontSize: labelSize,
            fontWeight: 700,
            lineHeight: theme.lineHeight,
            color: c.text,
            opacity: labelIn,
            transform: `translateY(${(1 - labelIn) * 16}px)`,
            ...clampStyle(isPercent ? 3 : 2),
          }}
        >
          <Highlight
            start={countStart + countFrames}
            active={emphasis === "highlight"}
          >
            {stat.label}
          </Highlight>
        </div>
      ) : null}
      {scene.body ? (
        <div
          style={{
            fontSize: bodySize,
            lineHeight: theme.bodyLineHeight,
            color: c.textMuted,
            opacity: labelIn,
            ...clampStyle(3),
          }}
        >
          {scene.body}
        </div>
      ) : null}
    </div>
  );

  if (isPercent) {
    const r = RING / 2 - 24;
    const circ = 2 * Math.PI * r;
    return (
      <SceneFrame scene={scene} timing={timing}>
        <div
          style={{
            position: "absolute",
            insetInline: SAFE.x,
            top: SAFE.top,
            height: SAFE.height,
            display: "flex",
            alignItems: "center",
            gap: 140,
          }}
        >
          <div
            style={{
              position: "relative",
              width: RING,
              height: RING,
              flexShrink: 0,
              transform: `scale(${0.8 + 0.2 * Math.min(1, pop)})`,
              opacity: Math.min(1, pop * 1.5),
            }}
          >
            <svg
              width={RING}
              height={RING}
              viewBox={`0 0 ${RING} ${RING}`}
              style={{ transform: theme.rtl ? "scaleX(-1)" : undefined }}
            >
              <circle
                cx={RING / 2}
                cy={RING / 2}
                r={r}
                fill={c.surfaceStrong}
                stroke={c.primarySoft}
                strokeWidth={34}
              />
              <circle
                cx={RING / 2}
                cy={RING / 2}
                r={r}
                fill="none"
                stroke={c.accent}
                strokeWidth={34}
                strokeLinecap="round"
                strokeDasharray={`${circ} ${circ}`}
                strokeDashoffset={circ * (1 - (value / 100) * progress)}
                transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
              />
            </svg>
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 92,
                fontWeight: 800,
                color: c.text,
                fontVariantNumeric: "tabular-nums",
              }}
              dir="ltr"
            >
              {ringNumber}
              <span style={{ fontSize: 48, color: c.textMuted, marginLeft: 4 }}>
                {stat.suffix}
              </span>
            </div>
          </div>
          {textBlock}
        </div>
      </SceneFrame>
    );
  }

  return (
    <SceneFrame scene={scene} timing={timing}>
      {/* Radiating burst behind the number */}
      <svg
        width={1920}
        height={1080}
        style={{ position: "absolute", inset: 0 }}
      >
        {Array.from({ length: 24 }, (_, i) => {
          const a = (i / 24) * Math.PI * 2 + frame * 0.002;
          const grow = interpolate(frame, [start + 4, start + 30], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.out(Easing.cubic),
          });
          const r1 = 300;
          const r2 = 300 + (i % 2 ? 90 : 160) * grow;
          return (
            <line
              key={i}
              x1={960 + Math.cos(a) * r1}
              y1={450 + Math.sin(a) * r1 * 0.62}
              x2={960 + Math.cos(a) * r2}
              y2={450 + Math.sin(a) * r2 * 0.62}
              stroke={alpha(
                i % 3 === 0 ? c.accent : c.primary,
                i % 3 === 0 ? 0.5 : 0.16,
              )}
              strokeWidth={i % 3 === 0 ? 6 : 4}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div
        style={{
          position: "absolute",
          insetInline: SAFE.x,
          top: SAFE.top,
          height: SAFE.height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {textBlock}
      </div>
    </SceneFrame>
  );
}

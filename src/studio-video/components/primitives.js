import React, { createElement } from "react";
import {
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";
import { resolveIcon } from "../icons.js";
import { enterStyle, typewriterSlice } from "../lib/motion.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { useVideo } from "./context.js";

/** Spring progress (0 -> ~1) starting at `delay` frames. */
export function useEnter(
  delay = 0,
  { damping = 200, mass = 1, stiffness = 100, durationInFrames } = {},
) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({
    frame: frame - delay,
    fps,
    config: { damping, mass, stiffness },
    durationInFrames,
  });
}

/** Linear-eased progress between two frames (clamped). */
export function useProgress(
  start,
  end,
  easing = Easing.bezier(0.33, 1, 0.68, 1),
) {
  const frame = useCurrentFrame();
  if (end <= start) return frame >= start ? 1 : 0;
  return interpolate(frame, [start, end], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });
}

/** Wraps children with the storyboard enter animation. */
export function Reveal({
  delay = 0,
  kind = "fade",
  distance,
  style,
  children,
  as = "div",
  springConfig,
}) {
  const { theme } = useVideo();
  const p = useEnter(delay, springConfig);
  return createElement(
    as,
    {
      style: { ...style, ...enterStyle(kind, p, { rtl: theme.rtl, distance }) },
    },
    children,
  );
}

/** Text revealed progressively (by word for Arabic so letters keep their joined shapes). */
export function Typewriter({
  text,
  start = 0,
  durationInFrames = 30,
  byWord,
  caret = true,
  style,
}) {
  const { theme } = useVideo();
  const frame = useCurrentFrame();
  const p = interpolate(
    frame,
    [start, start + Math.max(1, durationInFrames)],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const wordMode = byWord ?? theme.language === "ar";
  const visible = typewriterSlice(text, p, { byWord: wordMode });
  const blink = Math.floor(frame / 15) % 2 === 0;
  return (
    <span style={style}>
      {visible}
      {/* Invisible remainder keeps the layout stable while typing. */}
      <span style={{ opacity: 0 }}>
        {String(text ?? "").slice(visible.length)}
      </span>
      {caret && p < 1 ? (
        <span
          style={{
            display: "inline-block",
            width: "0.08em",
            height: "0.9em",
            marginInlineStart: "0.04em",
            verticalAlign: "-0.08em",
            background: theme.colors.accentInk,
            opacity: blink ? 1 : 0.2,
          }}
        />
      ) : null}
    </span>
  );
}

/** Accent marker that sweeps behind text from the start side (emphasis "highlight"). */
export function Highlight({ children, start = 0, active = true, color }) {
  const { theme } = useVideo();
  const p = useProgress(start, start + 18);
  if (!active) return <>{children}</>;
  return (
    <span style={{ position: "relative", display: "inline", zIndex: 0 }}>
      <span
        aria-hidden
        style={{
          position: "absolute",
          insetInlineStart: "-0.12em",
          insetInlineEnd: "-0.12em",
          bottom: "0.06em",
          height: "0.42em",
          borderRadius: "0.2em",
          background: color ?? theme.colors.accentSoft,
          transformOrigin: theme.rtl ? "right center" : "left center",
          transform: `scaleX(${p})`,
          zIndex: -1,
        }}
      />
      {children}
    </span>
  );
}

/** Lucide icon by storyboard name (rendered as inline SVG). */
export function SceneIcon({
  name,
  fallback,
  size = 64,
  color = "currentColor",
  strokeWidth = 1.8,
  style,
}) {
  return createElement(resolveIcon(name, fallback), {
    size,
    color,
    strokeWidth,
    style,
    absoluteStrokeWidth: false,
  });
}

/**
 * Text auto-sized to fit a box, with line clamping as a hard guarantee against overflow.
 */
export function FitText({
  text,
  maxWidth,
  maxHeight,
  maxLines = 3,
  maxSize = 96,
  minSize = 24,
  lineHeight,
  weight = 700,
  font = "display",
  color,
  style,
  children,
}) {
  const { theme } = useVideo();
  const lh = lineHeight ?? theme.lineHeight;
  const weightFactor = weight >= 700 ? 1.06 : 1;
  const fontSize = fitFontSize(text, {
    maxWidth,
    maxHeight,
    maxLines,
    maxSize,
    minSize,
    lineHeight: lh,
    weightFactor,
  });
  return (
    <div
      style={{
        fontFamily: theme.fonts[font] ?? theme.fonts.display,
        fontWeight: weight,
        fontSize,
        lineHeight: lh,
        color: color ?? theme.colors.text,
        letterSpacing: fontSize >= 64 ? theme.tracking(-0.02) : "normal",
        maxWidth,
        ...clampStyle(maxLines),
        ...style,
      }}
    >
      {children ?? text}
    </div>
  );
}

/** Small uppercase-ish label above headings. */
export function Eyebrow({ children, delay = 0, color }) {
  const { theme } = useVideo();
  const p = useEnter(delay);
  if (!children) return null;
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 14,
        fontFamily: theme.fonts.body,
        fontWeight: 700,
        fontSize: 26,
        letterSpacing: theme.tracking(0.14),
        textTransform: theme.language === "ar" ? "none" : "uppercase",
        color: color ?? theme.colors.primaryInk,
        opacity: p,
        transform: `translateY(${(1 - p) * 10}px)`,
      }}
    >
      <span
        style={{
          width: 44 * p,
          height: 4,
          borderRadius: 2,
          background: theme.colors.accent,
        }}
      />
      {children}
    </div>
  );
}

/** Rounded card surface used by most scenes. */
export function Card({ children, style, tone = "surface" }) {
  const { theme } = useVideo();
  const bg =
    tone === "primary"
      ? theme.colors.primary
      : tone === "strong"
        ? theme.colors.surfaceStrong
        : theme.colors.surface;
  return (
    <div
      style={{
        background: bg,
        borderRadius: theme.radius.lg,
        border: `1.5px solid ${theme.colors.border}`,
        boxShadow: theme.colors.shadow,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

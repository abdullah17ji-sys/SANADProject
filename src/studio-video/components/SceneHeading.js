import React from "react";
import { clampStyle, fitFontSize, fittedBlockHeight } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";
import { useVideo } from "./context.js";
import { Eyebrow, Highlight, Reveal, Typewriter } from "./primitives.js";
import { contentStart } from "./SceneFrame.js";

const EYEBROW_HEIGHT = 36 + 18;

/**
 * Where content can start below a SceneHeading rendered at the top of the safe area with the same
 * options. Never higher than `min` so short headings keep a consistent rhythm.
 */
export function contentTopBelowHeading(
  text,
  theme,
  {
    width = 1620,
    maxLines = 2,
    maxSize = 72,
    minSize = 40,
    eyebrow = false,
    gap = 44,
    min = 0,
  } = {},
) {
  const value = String(text ?? "").trim();
  if (!value && !eyebrow) return Math.max(min, SAFE.top + 10);
  const h = fittedBlockHeight(value, {
    maxWidth: width,
    maxLines,
    maxSize,
    minSize,
    lineHeight: theme.lineHeight,
    weightFactor: 1.06,
  });
  return Math.max(
    min,
    Math.round(SAFE.top + 10 + (eyebrow ? EYEBROW_HEIGHT : 0) + h + gap),
  );
}

/** Scene heading honoring motion.enter (typewriter / draw / slide...) and emphasis "highlight". */
export function SceneHeading({
  scene,
  timing,
  text,
  eyebrow,
  width = 1620,
  maxLines = 2,
  maxSize = 72,
  minSize = 40,
  color,
  align = "start",
  delay = 0,
}) {
  const { theme } = useVideo();
  const value = String(text ?? "").trim();
  if (!value && !eyebrow) return null;
  const start = contentStart(timing) + delay;
  const enter = scene?.motion?.enter ?? "fade";
  const fontSize = fitFontSize(value, {
    maxWidth: width,
    maxLines,
    maxSize,
    minSize,
    lineHeight: theme.lineHeight,
    weightFactor: 1.06,
  });
  const highlight = scene?.motion?.emphasis === "highlight";

  const content =
    enter === "typewriter" ? (
      <Typewriter
        text={value}
        start={start + 4}
        durationInFrames={Math.min(45, 10 + value.length)}
      />
    ) : (
      <Highlight start={start + 16} active={highlight}>
        {value}
      </Highlight>
    );

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 18,
        alignItems: align === "center" ? "center" : "flex-start",
        textAlign: align,
      }}
    >
      {eyebrow ? <Eyebrow delay={start}>{eyebrow}</Eyebrow> : null}
      {value ? (
        <Reveal
          delay={start + 2}
          kind={
            enter === "typewriter"
              ? "fade"
              : enter === "draw"
                ? "draw"
                : enter === "slide-side"
                  ? "slide-side"
                  : "slide-up"
          }
          distance={34}
        >
          <h1
            style={{
              margin: 0,
              maxWidth: width,
              fontFamily: theme.fonts.display,
              fontWeight: 800,
              fontSize,
              lineHeight: theme.lineHeight,
              letterSpacing: theme.tracking(-0.025),
              color: color ?? theme.colors.text,
              ...clampStyle(maxLines),
            }}
          >
            {content}
          </h1>
        </Reveal>
      ) : null}
    </div>
  );
}

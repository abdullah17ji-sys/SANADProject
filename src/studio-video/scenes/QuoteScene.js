import React from "react";
import { splitWordsForMotion } from "../lib/bidi.js";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useVideo } from "../components/context.js";
import { Eyebrow, Highlight, SceneIcon } from "../components/primitives.js";
import {
  SceneFrame,
  contentStart,
  revealEnd,
} from "../components/SceneFrame.js";
import { alpha } from "../lib/color.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";

/** Quotation / definition: words light up in reading order, author slides in at the end. */
export function QuoteScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, labels } = useVideo();
  const c = theme.colors;
  const start = contentStart(timing);
  const enter = scene.motion?.enter ?? "fade";
  const emphasis = scene.motion?.emphasis ?? "none";

  const text = (scene.quote?.text || scene.body || "").trim();
  const author = (scene.quote?.author || "").trim();
  const width = 1440;
  const fontSize = fitFontSize(text, {
    maxWidth: width,
    maxLines: 5,
    maxHeight: 480,
    maxSize: 72,
    minSize: 34,
    lineHeight: theme.lineHeight + 0.08,
    weightFactor: 1.04,
  });
  const words = splitWordsForMotion(text, theme.rtl);

  const readStart = start + 12;
  const readEnd = Math.min(
    revealEnd(timing, fps),
    readStart + Math.max(20, words.length * (enter === "typewriter" ? 4 : 2.5)),
  );
  const markIn = spring({
    frame: frame - start,
    fps,
    config: { damping: 12, mass: 0.8 },
  });
  const authorIn = spring({
    frame: frame - readEnd,
    fps,
    config: { damping: 200 },
  });
  const card = spring({ frame: frame - start, fps, config: { damping: 200 } });

  return (
    <SceneFrame scene={scene} timing={timing}>
      <div
        style={{
          position: "absolute",
          insetInlineEnd: 90,
          top: 70,
          fontFamily: "Georgia, serif",
          fontSize: 560,
          lineHeight: 1,
          color: alpha(c.primary, 0.06),
          transform: theme.rtl ? "scaleX(-1)" : undefined,
          pointerEvents: "none",
        }}
      >
        ”
      </div>
      <div
        style={{
          position: "absolute",
          left: (1920 - (width + 160)) / 2,
          top: SAFE.top + 20,
          width: width + 160,
          height: SAFE.height - 40,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 36,
          paddingInline: 80,
          boxSizing: "border-box",
          opacity: card,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <div
            style={{
              width: 112,
              height: 112,
              borderRadius: 36,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: c.accent,
              transform: `scale(${markIn}) rotate(${(1 - markIn) * -20}deg)`,
            }}
          >
            <SceneIcon
              name="Quote"
              size={60}
              color={c.onAccent}
              strokeWidth={2.2}
              style={{ transform: theme.rtl ? "scaleX(-1)" : undefined }}
            />
          </div>
          <Eyebrow delay={start + 4}>
            {scene.heading || labels.definition}
          </Eyebrow>
        </div>

        <blockquote
          style={{
            margin: 0,
            fontFamily: theme.fonts.display,
            fontWeight: 700,
            fontSize,
            lineHeight: theme.lineHeight + 0.08,
            letterSpacing: theme.tracking(-0.015),
            color: c.text,
            ...clampStyle(5),
          }}
        >
          {words.map((word, i) => {
            const at =
              readStart +
              ((readEnd - readStart) * i) / Math.max(1, words.length);
            const p = interpolate(
              frame,
              [at, at + (enter === "typewriter" ? 1 : 8)],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
            );
            const base = enter === "typewriter" ? p : 0.16 + 0.84 * p;
            const content =
              emphasis === "highlight" &&
              i >= words.length - Math.min(3, words.length) ? (
                <Highlight start={readEnd + 4}>{word}</Highlight>
              ) : (
                word
              );
            return (
              <React.Fragment key={i}>
                <span
                  style={{
                    opacity: base,
                    color: p > 0.5 ? c.text : c.textMuted,
                  }}
                >
                  {content}
                </span>
                {i < words.length - 1 ? " " : null}
              </React.Fragment>
            );
          })}
        </blockquote>

        {author ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 20,
              opacity: authorIn,
              transform: `translateX(${(1 - authorIn) * 30 * (theme.rtl ? 1 : -1)}px)`,
            }}
          >
            <span
              style={{
                width: 70,
                height: 4,
                borderRadius: 2,
                background: c.primary,
              }}
            />
            <span
              style={{
                fontSize: 34,
                fontWeight: 600,
                color: c.textMuted,
                ...clampStyle(1),
              }}
            >
              {author}
            </span>
          </div>
        ) : null}
      </div>
    </SceneFrame>
  );
}

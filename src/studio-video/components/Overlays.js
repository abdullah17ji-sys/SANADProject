import React, { useState } from "react";
import {
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { alpha } from "../lib/color.js";
import { captionAt } from "../lib/captions.js";
import { clampStyle, truncateText } from "../lib/text-fit.js";
import { useVideo } from "./context.js";

const initials = (name) =>
  String(name ?? "")
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase();

/**
 * Lower third: academy logo/name + lesson title, bottom start corner. `visibility` (0..1) lets the
 * parent hide it on title/outro cards that already show the same information.
 */
export function LowerThird({ visibility = 1 }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, props } = useVideo();
  const [logoFailed, setLogoFailed] = useState(false);
  const enter = spring({ frame: frame - 10, fps, config: { damping: 200 } });
  const opacity = Math.min(enter, visibility);
  if (opacity <= 0.001) return null;

  const c = theme.colors;
  const academy = props.brand.academyName?.trim();
  const logo = props.brand.logoUrl?.trim();
  const title = truncateText(props.title, 70);
  const shift = (1 - opacity) * 30 * (theme.rtl ? 1 : -1);

  return (
    <div
      style={{
        position: "absolute",
        insetInlineStart: 56,
        bottom: 34,
        maxWidth: 900,
        display: "flex",
        alignItems: "center",
        gap: 18,
        padding: "12px 26px 12px 12px",
        paddingInlineStart: 12,
        paddingInlineEnd: 28,
        borderRadius: 999,
        background: alpha(c.surfaceStrong, theme.dark ? 0.82 : 0.86),
        border: `1.5px solid ${c.border}`,
        boxShadow: `0 14px 40px ${alpha("#000000", theme.dark ? 0.35 : 0.1)}`,
        opacity,
        transform: `translateX(${shift}px)`,
      }}
    >
      <div
        style={{
          width: 60,
          height: 60,
          flexShrink: 0,
          borderRadius: 999,
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: c.primary,
          color: c.onPrimary,
          fontFamily: theme.fonts.display,
          fontWeight: 800,
          fontSize: 24,
        }}
      >
        {logo && !logoFailed ? (
          <Img
            src={logo}
            maxRetries={1}
            onImageError={() => setLogoFailed(true)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              background: "#ffffff",
            }}
          />
        ) : (
          initials(academy || props.title) || "•"
        )}
      </div>
      <div
        style={{
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          gap: 2,
        }}
      >
        {academy ? (
          <div
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: c.primaryInk,
              ...clampStyle(1),
            }}
          >
            {truncateText(academy, 60)}
          </div>
        ) : null}
        <div
          style={{
            fontSize: academy ? 24 : 26,
            fontWeight: 600,
            color: c.text,
            ...clampStyle(1),
          }}
        >
          {title}
        </div>
      </div>
    </div>
  );
}

/** Thin progress bar along the bottom edge; grows from the start side. */
export function ProgressBar({ totalFrames }) {
  const frame = useCurrentFrame();
  const { theme } = useVideo();
  const p = totalFrames > 1 ? Math.min(1, frame / (totalFrames - 1)) : 1;
  return (
    <div
      style={{
        position: "absolute",
        insetInline: 0,
        bottom: 0,
        height: 8,
        background: alpha(theme.colors.text, 0.08),
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          insetInlineStart: 0,
          width: `${p * 100}%`,
          background: `linear-gradient(${theme.rtl ? "270deg" : "90deg"}, ${theme.colors.primary}, ${theme.colors.accent})`,
          borderStartEndRadius: 4,
          borderEndEndRadius: 4,
        }}
      />
    </div>
  );
}

/**
 * Burned-in captions. `tracks` = per scene { from, audioFrom, phrases }. Shows the phrase being
 * spoken now (preferring the latest scene during transitions) with the active word highlighted.
 */
export function Captions({ tracks, lifted = true }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme } = useVideo();
  const c = theme.colors;

  let current = null;
  for (let i = tracks.length - 1; i >= 0 && !current; i -= 1) {
    const track = tracks[i];
    if (frame < track.from || frame >= track.from + track.durationInFrames)
      continue;
    const timeMs = ((frame - track.from - track.audioFrom) / fps) * 1000;
    const hit = captionAt(track.phrases, timeMs);
    if (hit) {
      const phrase = track.phrases[hit.phraseIndex];
      const phraseStartFrame =
        track.from +
        track.audioFrom +
        Math.round((phrase.startMs / 1000) * fps) -
        4;
      current = {
        phrase,
        wordIndex: hit.wordIndex,
        key: `${i}-${hit.phraseIndex}`,
        startFrame: phraseStartFrame,
      };
    }
  }
  if (!current) return null;

  const pop = spring({
    frame: frame - current.startFrame,
    fps,
    config: { damping: 200 },
    durationInFrames: 10,
  });
  const opacity = interpolate(pop, [0, 1], [0, 1]);
  const fontSize = current.phrase.text.length > 52 ? 36 : 40;

  return (
    <div
      style={{
        position: "absolute",
        insetInline: 0,
        bottom: lifted ? 140 : 70,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        key={current.key}
        dir={theme.direction}
        style={{
          maxWidth: 1480,
          padding: "14px 30px",
          borderRadius: 22,
          background: alpha("#0b0f0d", 0.78),
          boxShadow: `0 12px 40px ${alpha("#000000", 0.25)}`,
          color: "#ffffff",
          fontFamily: theme.fonts.body,
          fontWeight: 600,
          fontSize,
          lineHeight: theme.language === "ar" ? 1.6 : 1.35,
          textAlign: "center",
          opacity,
          transform: `translateY(${(1 - pop) * 12}px) scale(${0.98 + pop * 0.02})`,
          ...clampStyle(2),
        }}
      >
        {current.phrase.words.map((w, j) => {
          const active = j === current.wordIndex;
          const spoken = j < current.wordIndex;
          return (
            <React.Fragment key={j}>
              {j > 0 ? " " : null}
              <span
                style={{
                  borderRadius: 10,
                  padding: "0 0.16em",
                  margin: "0 -0.16em",
                  background: active ? c.accent : "transparent",
                  color: active
                    ? c.onAccent
                    : spoken
                      ? "#ffffff"
                      : alpha("#ffffff", 0.62),
                  boxDecorationBreak: "clone",
                  WebkitBoxDecorationBreak: "clone",
                }}
              >
                {w.text}
              </span>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

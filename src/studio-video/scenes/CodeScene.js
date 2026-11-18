import React, { useMemo } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useVideo } from "../components/context.js";
import {
  SceneFrame,
  contentStart,
  revealEnd,
} from "../components/SceneFrame.js";
import {
  SceneHeading,
  contentTopBelowHeading,
} from "../components/SceneHeading.js";
import { alpha } from "../lib/color.js";
import {
  codeFontSize,
  lineOffsets,
  sliceTokens,
  tokenizeCode,
} from "../lib/code.js";
import { hasArabic } from "../lib/text-fit.js";
import { CODE_COLORS, SAFE } from "../theme.js";

const MAX_LINES = 22;
const MAX_COLS = 90;

/** Editor window: code appears line by line (or typed), then highlighted lines come into focus. */
export function CodeScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, labels } = useVideo();
  const c = theme.colors;
  const start = contentStart(timing);
  const enter = scene.motion?.enter ?? "fade";
  const language = scene.code?.language || "text";

  const allLines = useMemo(
    () => tokenizeCode(scene.code?.source ?? "", language),
    [scene.code?.source, language],
  );
  const truncated = allLines.length > MAX_LINES;
  const lines = truncated ? allLines.slice(0, MAX_LINES) : allLines;
  const lineText = (tokens) => tokens.map((t) => t.text).join("");
  const longest = Math.min(
    MAX_COLS,
    Math.max(10, ...lines.map((l) => lineText(l).length)),
  );

  const hasHeading = Boolean(scene.heading);
  const windowTop = contentTopBelowHeading(scene.heading, theme, {
    maxLines: 2,
    maxSize: 58,
    minSize: 36,
    gap: 36,
  });
  const windowHeight = SAFE.bottom - windowTop;
  const gutter = String(lines.length).length * 0.62 + 1.6; // in em
  const bodyPad = 34;
  const fontSize = codeFontSize(
    lines.length + (truncated ? 1 : 0),
    longest + gutter / 0.6,
    {
      maxWidth: SAFE.width - bodyPad * 2,
      maxHeight: windowHeight - 70 - bodyPad * 2,
      maxSize: 34,
      minSize: 17,
    },
  );

  // Reveal schedule.
  const { offsets, total: totalChars } = lineOffsets(lines);
  const revealStart = start + 18;
  const revealSpan = Math.max(
    12,
    Math.min(
      revealEnd(timing, fps) - revealStart,
      enter === "typewriter" ? Math.ceil(totalChars / 2.2) : lines.length * 5,
    ),
  );
  const typedChars =
    enter === "typewriter"
      ? Math.floor(
          interpolate(
            frame,
            [revealStart, revealStart + revealSpan],
            [0, totalChars],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
          ),
        )
      : Infinity;
  const highlight = new Set(
    (scene.code?.highlight ?? []).filter((n) => n >= 1 && n <= lines.length),
  );
  const focusAt = revealStart + revealSpan + 10;
  const focus = highlight.size
    ? interpolate(frame, [focusAt, focusAt + 15], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;
  const win = spring({
    frame: frame - start - 4,
    fps,
    config: { damping: 200 },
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
          maxLines={2}
          maxSize={58}
          minSize={36}
        />
      </div>

      <div
        dir="ltr"
        style={{
          position: "absolute",
          left: SAFE.x,
          top: windowTop,
          width: SAFE.width,
          height: windowHeight,
          borderRadius: 30,
          overflow: "hidden",
          background: c.codeBg,
          boxShadow: `0 40px 90px ${alpha("#000000", 0.32)}`,
          border: `1.5px solid ${alpha("#ffffff", 0.08)}`,
          opacity: win,
          transform: `translateY(${(1 - win) * 40}px) scale(${0.97 + 0.03 * win})`,
          direction: "ltr",
        }}
      >
        <div
          style={{
            height: 70,
            display: "flex",
            alignItems: "center",
            gap: 12,
            paddingInline: 28,
            background: alpha("#ffffff", 0.04),
            borderBottom: `1.5px solid ${alpha("#ffffff", 0.06)}`,
          }}
        >
          {["#ff5f57", "#febc2e", "#28c840"].map((dot) => (
            <span
              key={dot}
              style={{
                width: 16,
                height: 16,
                borderRadius: 999,
                background: dot,
              }}
            />
          ))}
          <span
            dir={theme.direction}
            style={{
              marginLeft: "auto",
              padding: "6px 16px",
              borderRadius: 999,
              background: alpha(c.accent, 0.18),
              color: c.accent,
              fontFamily: theme.fonts.body,
              fontWeight: 700,
              fontSize: 20,
            }}
          >
            {language && language !== "text" ? language : labels.code}
          </span>
        </div>
        <div
          style={{
            padding: bodyPad,
            fontFamily: theme.fonts.mono,
            fontSize,
            lineHeight: 1.5,
            color: CODE_COLORS.plain,
            whiteSpace: "pre",
          }}
        >
          {lines.map((tokens, i) => {
            const n = i + 1;
            const appear =
              enter === "typewriter"
                ? 1
                : interpolate(
                    frame,
                    [
                      revealStart +
                        (i * revealSpan) / Math.max(1, lines.length),
                      revealStart +
                        (i * revealSpan) / Math.max(1, lines.length) +
                        8,
                    ],
                    [0, 1],
                    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
                  );
            const isHl = highlight.has(n);
            const dim = highlight.size && !isHl ? 1 - 0.55 * focus : 1;
            const text = lineText(tokens);
            const visibleChars = Math.max(
              0,
              Math.min(text.length, typedChars - offsets[i]),
            );
            if (
              enter === "typewriter" &&
              visibleChars <= 0 &&
              text.length > 0
            ) {
              return <div key={i} style={{ height: `${1.5}em` }} />;
            }
            return (
              <div
                key={i}
                style={{
                  position: "relative",
                  display: "flex",
                  opacity: appear * dim,
                  transform: `translateX(${(1 - appear) * -18}px)`,
                  maxWidth: "100%",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {isHl ? (
                  <span
                    style={{
                      position: "absolute",
                      left: -bodyPad,
                      right: -bodyPad,
                      top: 0,
                      bottom: 0,
                      background: alpha(c.accent, 0.16),
                      borderLeft: `6px solid ${c.accent}`,
                      transformOrigin: "left",
                      transform: `scaleX(${focus})`,
                    }}
                  />
                ) : null}
                <span
                  style={{
                    position: "relative",
                    width: `${gutter}em`,
                    flexShrink: 0,
                    color:
                      isHl && focus > 0.5 ? c.accent : alpha("#ffffff", 0.28),
                    textAlign: "right",
                    paddingRight: "1.1em",
                  }}
                >
                  {n}
                </span>
                <span
                  style={{
                    position: "relative",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {sliceTokens(tokens, visibleChars).map((t, j) => (
                    <span
                      key={j}
                      style={{
                        color: CODE_COLORS[t.kind] ?? CODE_COLORS.plain,
                        fontStyle:
                          t.kind === "comment" && !hasArabic(t.text)
                            ? "italic"
                            : "normal",
                        fontFamily: hasArabic(t.text)
                          ? theme.fonts.body
                          : undefined,
                        unicodeBidi: "isolate",
                      }}
                    >
                      {t.text}
                    </span>
                  ))}
                  {enter === "typewriter" &&
                  visibleChars < text.length &&
                  visibleChars > 0 ? (
                    <span
                      style={{
                        display: "inline-block",
                        width: "0.55em",
                        height: "1.1em",
                        verticalAlign: "-0.2em",
                        background: c.accent,
                      }}
                    />
                  ) : null}
                </span>
              </div>
            );
          })}
          {truncated ? (
            <div
              style={{
                color: alpha("#ffffff", 0.4),
                paddingLeft: `${gutter}em`,
              }}
            >
              …
            </div>
          ) : null}
        </div>
      </div>
    </SceneFrame>
  );
}

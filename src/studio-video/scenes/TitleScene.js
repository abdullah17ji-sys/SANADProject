import React from "react";
import { splitWordsForMotion } from "../lib/bidi.js";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useVideo } from "../components/context.js";
import { Eyebrow, SceneIcon, Typewriter } from "../components/primitives.js";
import { SceneFrame, contentStart } from "../components/SceneFrame.js";
import { alpha } from "../lib/color.js";
import { pulseScale } from "../lib/motion.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";

/** Opening card: kinetic typography on the primary color, word by word. */
export function TitleScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, props, labels } = useVideo();
  const c = theme.colors;
  const start = contentStart(timing);
  const enter = scene.motion?.enter ?? "fade";
  const emphasis = scene.motion?.emphasis ?? "none";

  const title = (scene.heading || props.title || labels.untitled).trim();
  const subtitle = scene.body?.trim() ?? "";
  const hasIcon = Boolean(scene.icon);
  const textWidth = hasIcon ? 1180 : 1500;
  const fontSize = fitFontSize(title, {
    maxWidth: textWidth,
    maxLines: 3,
    maxHeight: 470,
    maxSize: 128,
    minSize: 56,
    lineHeight: theme.lineHeight,
    weightFactor: 1.08,
  });
  const subSize = fitFontSize(subtitle, {
    maxWidth: textWidth,
    maxLines: 2,
    maxSize: 42,
    minSize: 28,
    lineHeight: theme.bodyLineHeight,
  });

  const words = splitWordsForMotion(title, theme.rtl);
  const stagger = Math.max(
    2,
    Math.min(5, Math.round(30 / Math.max(1, words.length))),
  );
  const lastWordAt = start + 4 + stagger * (words.length - 1);
  const bar = spring({
    frame: frame - lastWordAt - 6,
    fps,
    config: { damping: 200 },
  });
  const sub = spring({
    frame: frame - lastWordAt - 12,
    fps,
    config: { damping: 200 },
  });
  const groupScale =
    enter === "scale"
      ? interpolate(
          spring({ frame: frame - start, fps, config: { damping: 200 } }),
          [0, 1],
          [0.86, 1],
        )
      : 1;

  const ringSpin = frame * 0.25;
  const iconEnter = spring({
    frame: frame - start - 6,
    fps,
    config: { damping: 14, mass: 0.8 },
  });
  const iconScale =
    iconEnter *
    (emphasis === "pulse" ? pulseScale(frame, fps, start + 30, 0.05) : 1);

  return (
    <SceneFrame scene={scene} timing={timing} variant="inverted">
      {/* Decorative concentric rings on the end side */}
      <svg
        width={900}
        height={900}
        viewBox="0 0 900 900"
        style={{
          position: "absolute",
          top: 90,
          insetInlineEnd: -180,
          opacity: 0.9,
        }}
      >
        {[420, 330, 240].map((r, i) => (
          <circle
            key={r}
            cx={450}
            cy={450}
            r={r}
            fill="none"
            stroke={alpha(
              i === 1 ? c.accent : c.onPrimary,
              i === 1 ? 0.55 : 0.14,
            )}
            strokeWidth={i === 1 ? 3 : 2}
            strokeDasharray={i === 1 ? "14 22" : i === 0 ? "2 14" : undefined}
            transform={`rotate(${(i % 2 ? -1 : 1) * ringSpin} 450 450)`}
            opacity={interpolate(frame - start - i * 5, [0, 20], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })}
          />
        ))}
      </svg>

      {hasIcon ? (
        <div
          style={{
            position: "absolute",
            top: 330,
            insetInlineEnd: 170,
            width: 300,
            height: 300,
            borderRadius: 999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: alpha(c.onPrimary, 0.1),
            border: `2px solid ${alpha(c.onPrimary, 0.25)}`,
            transform: `scale(${iconScale})`,
            opacity: Math.min(1, iconEnter),
          }}
        >
          <SceneIcon
            name={scene.icon}
            fallback="GraduationCap"
            size={150}
            color={c.accent}
            strokeWidth={1.6}
          />
        </div>
      ) : null}

      <div
        style={{
          position: "absolute",
          insetInlineStart: 150,
          top: 0,
          bottom: 120,
          width: textWidth,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 34,
          transform: `scale(${groupScale})`,
          transformOrigin: theme.rtl ? "right center" : "left center",
        }}
      >
        <Eyebrow delay={start} color={c.accent}>
          {props.brand.academyName?.trim() || labels.lesson}
        </Eyebrow>

        <h1
          style={{
            margin: 0,
            fontFamily: theme.fonts.display,
            fontWeight: 800,
            fontSize,
            lineHeight: theme.lineHeight,
            letterSpacing: theme.tracking(-0.03),
            color: c.onPrimary,
            ...clampStyle(3),
          }}
        >
          {enter === "typewriter" ? (
            <Typewriter
              text={title}
              start={start + 4}
              durationInFrames={Math.min(50, 12 + title.length)}
            />
          ) : (
            words.map((word, i) => {
              const p = spring({
                frame: frame - start - 4 - i * stagger,
                fps,
                config: { damping: 15, mass: 0.7, stiffness: 120 },
              });
              const fromSide =
                enter === "slide-side"
                  ? (theme.rtl ? 1 : -1) * (1 - p) * 60
                  : 0;
              const rise = enter === "slide-side" ? 0 : (1 - p) * 60;
              return (
                <React.Fragment key={`${word}-${i}`}>
                  <span
                    style={{
                      display: "inline-block",
                      opacity: Math.min(1, p * 1.4),
                      transform: `translate(${fromSide}px, ${rise}px) rotate(${(1 - p) * (theme.rtl ? -4 : 4)}deg)`,
                      color:
                        emphasis === "highlight" && i === words.length - 1
                          ? c.accent
                          : c.onPrimary,
                    }}
                  >
                    {word}
                  </span>
                  {i < words.length - 1 ? " " : null}
                </React.Fragment>
              );
            })
          )}
        </h1>

        <div
          style={{
            width: 220,
            height: 10,
            borderRadius: 6,
            background: c.accent,
            transform: `scaleX(${bar})`,
            transformOrigin: theme.rtl ? "right" : "left",
          }}
        />

        {subtitle ? (
          <p
            style={{
              margin: 0,
              fontSize: subSize,
              lineHeight: theme.bodyLineHeight,
              fontWeight: 500,
              color: alpha(c.onPrimary, 0.82),
              opacity: sub,
              transform: `translateY(${(1 - sub) * 20}px)`,
              ...clampStyle(2),
            }}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
    </SceneFrame>
  );
}

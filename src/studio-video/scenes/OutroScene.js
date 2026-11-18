import React, { useState } from "react";
import {
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { useVideo } from "../components/context.js";
import { SceneIcon, Typewriter } from "../components/primitives.js";
import { SceneFrame, contentStart } from "../components/SceneFrame.js";
import { alpha } from "../lib/color.js";
import { pulseScale } from "../lib/motion.js";
import { clampStyle, fitFontSize, truncateText } from "../lib/text-fit.js";

/** Closing card on the primary color: message, call to action and the academy identity. */
export function OutroScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, props, labels } = useVideo();
  const c = theme.colors;
  const start = contentStart(timing);
  const enter = scene.motion?.enter ?? "fade";
  const emphasis = scene.motion?.emphasis ?? "none";
  const [logoFailed, setLogoFailed] = useState(false);

  const heading = (scene.heading || labels.thanksForWatching).trim();
  const body = scene.body?.trim() ?? "";
  const cta = (scene.bullets?.[0] || labels.upNext).trim();
  const academy = props.brand.academyName?.trim() ?? "";
  const logo = props.brand.logoUrl?.trim() ?? "";

  const headingSize = fitFontSize(heading, {
    maxWidth: 1400,
    maxLines: 2,
    maxSize: 110,
    minSize: 54,
    lineHeight: theme.lineHeight,
    weightFactor: 1.08,
  });
  const bodySize = fitFontSize(body, {
    maxWidth: 1300,
    maxLines: 3,
    maxSize: 40,
    minSize: 26,
    lineHeight: theme.bodyLineHeight,
  });

  const h = spring({ frame: frame - start, fps, config: { damping: 200 } });
  const b = spring({
    frame: frame - start - 10,
    fps,
    config: { damping: 200 },
  });
  const ctaIn = spring({
    frame: frame - start - 20,
    fps,
    config: { damping: 12, mass: 0.7 },
  });
  const brandIn = spring({
    frame: frame - start - 28,
    fps,
    config: { damping: 200 },
  });
  const ctaPulse =
    emphasis === "none" || emphasis === "pulse"
      ? pulseScale(frame, fps, start + 40, 0.03)
      : 1;
  const rings = [0, 1, 2].map((i) => ((frame - start + i * 30) % 90) / 90);

  return (
    <SceneFrame scene={scene} timing={timing} variant="inverted">
      <svg
        width={1920}
        height={1080}
        style={{ position: "absolute", inset: 0 }}
      >
        {rings.map((r, i) => (
          <circle
            key={i}
            cx={960}
            cy={480}
            r={260 + r * 520}
            fill="none"
            stroke={alpha(c.accent, 0.35 * (1 - r))}
            strokeWidth={3}
            opacity={interpolate(frame - start, [0, 20], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })}
          />
        ))}
      </svg>

      <div
        style={{
          position: "absolute",
          inset: 0,
          paddingBottom: 90,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          gap: 36,
        }}
      >
        <h1
          style={{
            margin: 0,
            maxWidth: 1400,
            fontFamily: theme.fonts.display,
            fontWeight: 800,
            fontSize: headingSize,
            lineHeight: theme.lineHeight,
            letterSpacing: theme.tracking(-0.03),
            color: c.onPrimary,
            opacity: h,
            transform: `translateY(${(1 - h) * 40}px) scale(${enter === "scale" ? 0.85 + 0.15 * h : 1})`,
            ...clampStyle(2),
          }}
        >
          {enter === "typewriter" ? (
            <Typewriter
              text={heading}
              start={start}
              durationInFrames={Math.min(45, 10 + heading.length)}
            />
          ) : (
            heading
          )}
        </h1>

        {body ? (
          <p
            style={{
              margin: 0,
              maxWidth: 1300,
              fontSize: bodySize,
              lineHeight: theme.bodyLineHeight,
              color: alpha(c.onPrimary, 0.82),
              opacity: b,
              transform: `translateY(${(1 - b) * 20}px)`,
              ...clampStyle(3),
            }}
          >
            {body}
          </p>
        ) : null}

        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 18,
            padding: "22px 44px",
            borderRadius: 999,
            background: c.accent,
            color: c.onAccent,
            fontSize: 38,
            fontWeight: 800,
            boxShadow: `0 18px 50px ${alpha("#000000", 0.25)}`,
            transform: `scale(${Math.max(0, ctaIn) * ctaPulse})`,
            maxWidth: 1100,
          }}
        >
          <span style={clampStyle(1)}>{truncateText(cta, 60)}</span>
          <SceneIcon
            name="ArrowRight"
            fallback="Rocket"
            size={40}
            color={c.onAccent}
            strokeWidth={2.6}
            style={{
              transform: theme.rtl ? "scaleX(-1)" : undefined,
              flexShrink: 0,
            }}
          />
        </div>
      </div>

      {academy || (logo && !logoFailed) ? (
        <div
          style={{
            position: "absolute",
            insetInline: 0,
            bottom: 70,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 20,
            opacity: brandIn,
            transform: `translateY(${(1 - brandIn) * 20}px)`,
          }}
        >
          {logo && !logoFailed ? (
            <Img
              src={logo}
              maxRetries={1}
              onImageError={() => setLogoFailed(true)}
              style={{
                width: 76,
                height: 76,
                borderRadius: 22,
                objectFit: "cover",
                background: "#ffffff",
              }}
            />
          ) : null}
          {academy ? (
            <span
              style={{
                fontSize: 34,
                fontWeight: 700,
                color: c.onPrimary,
                ...clampStyle(1),
              }}
            >
              {truncateText(academy, 60)}
            </span>
          ) : null}
        </div>
      ) : null}
    </SceneFrame>
  );
}

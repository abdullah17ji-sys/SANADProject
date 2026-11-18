import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { noise2D } from "@remotion/noise";
import { alpha, mix } from "../lib/color.js";
import { useVideo } from "./context.js";

/**
 * Branded, slowly moving backdrop: soft color blobs drifting on noise, a fine dot grid and a
 * vignette. Driven by the GLOBAL frame (`from` + local frame) so the same backdrop continues
 * seamlessly under scene transitions.
 *
 * variant "default" = brand background; "inverted" = primary color (title / outro cards).
 */
export function Background({ from = 0, variant = "default" }) {
  const frame = useCurrentFrame() + from;
  const { theme } = useVideo();
  const c = theme.colors;
  const inverted = variant === "inverted";
  const base = inverted ? c.primary : c.bg;
  const t = frame / 240;

  const blob = (seed, ax, ay) => ({
    x: ax + noise2D(`${seed}x`, t, 0) * 9,
    y: ay + noise2D(`${seed}y`, 0, t) * 9,
  });
  const a = blob("a", 18, 22);
  const b = blob("b", 82, 30);
  const d = blob("d", 62, 88);

  const blobA = inverted
    ? mix(c.primary, "#ffffff", 0.18)
    : alpha(c.primary, theme.dark ? 0.28 : 0.13);
  const blobB = inverted
    ? alpha(c.accent, 0.42)
    : alpha(c.accent, theme.dark ? 0.24 : 0.2);
  const blobC = inverted
    ? mix(c.primary, "#000000", 0.28)
    : alpha(mix(c.primary, c.accent, 0.5), 0.1);
  const dot = inverted ? alpha("#ffffff", 0.1) : c.grid;
  const drift = (frame * 0.15) % 40;

  return (
    <AbsoluteFill style={{ backgroundColor: base, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: [
            `radial-gradient(42% 52% at ${a.x}% ${a.y}%, ${blobA} 0%, transparent 70%)`,
            `radial-gradient(38% 46% at ${b.x}% ${b.y}%, ${blobB} 0%, transparent 70%)`,
            `radial-gradient(50% 50% at ${d.x}% ${d.y}%, ${blobC} 0%, transparent 72%)`,
          ].join(", "),
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${dot} 1.6px, transparent 1.7px)`,
          backgroundSize: "40px 40px",
          backgroundPosition: `${drift}px ${drift}px`,
          maskImage:
            "radial-gradient(ellipse 75% 70% at 50% 45%, black 30%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 75% 70% at 50% 45%, black 30%, transparent 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 120% 90% at 50% 40%, transparent 55%, ${alpha(
            inverted || theme.dark ? "#000000" : mix(c.primary, "#000000", 0.6),
            inverted || theme.dark ? 0.32 : 0.08,
          )} 100%)`,
        }}
      />
    </AbsoluteFill>
  );
}

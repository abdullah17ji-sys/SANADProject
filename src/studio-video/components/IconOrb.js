import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha } from "../lib/color.js";
import { pulseScale } from "../lib/motion.js";
import { SAFE } from "../theme.js";
import { useVideo } from "./context.js";
import { SceneIcon } from "./primitives.js";
import { contentStart } from "./SceneFrame.js";

/** Large icon badge on the end side with slowly rotating dashed rings. */
export function IconOrb({
  name,
  timing,
  pulse = false,
  size = 340,
  top = 250,
  fallback = "Lightbulb",
  style,
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme } = useVideo();
  const c = theme.colors;
  const start = contentStart(timing) + 8;
  const p = spring({
    frame: frame - start,
    fps,
    config: { damping: 13, mass: 0.8 },
  });
  const scale = p * (pulse ? pulseScale(frame, fps, start + 25, 0.05) : 1);
  return (
    <div
      style={{
        position: "absolute",
        insetInlineEnd: SAFE.x,
        top,
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: Math.min(1, p),
        transform: `scale(${scale})`,
        ...style,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 340 340"
        style={{ position: "absolute", inset: 0 }}
      >
        <circle
          cx={170}
          cy={170}
          r={164}
          fill="none"
          stroke={alpha(c.primary, 0.18)}
          strokeWidth={2}
          strokeDasharray="3 12"
          transform={`rotate(${frame * 0.3} 170 170)`}
        />
        <circle
          cx={170}
          cy={170}
          r={138}
          fill="none"
          stroke={alpha(c.accent, 0.7)}
          strokeWidth={3}
          strokeDasharray="40 260"
          strokeLinecap="round"
          transform={`rotate(${-frame * 0.8} 170 170)`}
        />
        <circle cx={170} cy={170} r={116} fill={c.primarySoft} />
      </svg>
      <SceneIcon
        name={name}
        fallback={fallback}
        size={size * 0.38}
        color={c.primaryInk}
        strokeWidth={1.7}
        style={{ position: "relative" }}
      />
    </div>
  );
}

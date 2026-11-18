import React, { useMemo } from "react";
import {
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  Easing,
} from "remotion";
import { evolvePath } from "@remotion/paths";
import { useVideo } from "../components/context.js";
import { SceneFrame, useItemCues } from "../components/SceneFrame.js";
import {
  SceneHeading,
  contentTopBelowHeading,
} from "../components/SceneHeading.js";
import { alpha } from "../lib/color.js";
import { layoutDiagram } from "../lib/layout.js";
import { pulseScale } from "../lib/motion.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";

const EDGE_FRAMES = 18;

/** Flow diagram: nodes pop in (synced to narration), edges draw themselves, labels follow. */
export function DiagramScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme } = useVideo();
  const c = theme.colors;
  const emphasis = scene.motion?.emphasis ?? "none";

  const hasHeading = Boolean(scene.heading);
  // Edge labels float ~40px above the top nodes, so keep extra room under the heading.
  const top = contentTopBelowHeading(scene.heading, theme, {
    maxLines: 1,
    maxSize: 60,
    minSize: 36,
    gap: 70,
  });
  const width = SAFE.width;
  const height = SAFE.bottom - top - 10;
  const layout = useMemo(
    () => layoutDiagram(scene.diagram, { width, height, rtl: theme.rtl }),
    [scene.diagram, width, height, theme.rtl],
  );

  const nodeTexts = layout.nodes.map((n) => n.label);
  const cues = useItemCues(nodeTexts, scene, timing, {
    startOffset: 10,
    minGap: 10,
  });
  const labelSize = Math.min(
    ...layout.nodes.map((n) =>
      fitFontSize(n.label, {
        maxWidth: n.w - 44,
        maxHeight: n.h - 26,
        maxLines: 2,
        maxSize: 34,
        minSize: 18,
        lineHeight: 1.25,
      }),
    ),
  );

  let latest = -1;
  cues.forEach((cue, i) => {
    if (frame >= cue) latest = i;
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
          maxLines={1}
          maxSize={60}
          minSize={36}
        />
      </div>

      <div style={{ position: "absolute", left: SAFE.x, top, width, height }}>
        <svg
          width={width}
          height={height}
          style={{ position: "absolute", inset: 0, overflow: "visible" }}
        >
          {layout.edges.map((edge, i) => {
            const startAt = cues[edge.order] + 6;
            const p = interpolate(
              frame,
              [startAt, startAt + EDGE_FRAMES],
              [0, 1],
              {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: Easing.inOut(Easing.cubic),
              },
            );
            if (p <= 0) return null;
            const evolved = evolvePath(p, edge.path);
            const head = spring({
              frame: frame - startAt - EDGE_FRAMES + 3,
              fps,
              config: { damping: 200 },
            });
            const deg = (edge.angle * 180) / Math.PI;
            return (
              <g key={`${edge.from}-${edge.to}-${i}`}>
                <path
                  d={edge.path}
                  fill="none"
                  stroke={alpha(c.primary, 0.12)}
                  strokeWidth={10}
                  strokeLinecap="round"
                  strokeDasharray={evolved.strokeDasharray}
                  strokeDashoffset={evolved.strokeDashoffset}
                />
                <path
                  d={edge.path}
                  fill="none"
                  stroke={c.primaryInk}
                  strokeWidth={4}
                  strokeLinecap="round"
                  strokeDasharray={evolved.strokeDasharray}
                  strokeDashoffset={evolved.strokeDashoffset}
                />
                <polygon
                  points="0,0 -20,-11 -15,0 -20,11"
                  fill={c.primaryInk}
                  transform={`translate(${edge.end.x} ${edge.end.y}) rotate(${deg}) scale(${head})`}
                  opacity={head}
                />
              </g>
            );
          })}
        </svg>

        {layout.edges.map((edge, i) => {
          if (!edge.label) return null;
          const at = cues[edge.order] + 6 + EDGE_FRAMES - 4;
          const p = spring({
            frame: frame - at,
            fps,
            config: { damping: 200 },
          });
          return (
            <div
              key={`label-${i}`}
              style={{
                position: "absolute",
                left: edge.labelAt.x,
                top: edge.labelAt.y,
                transform: `translate(-50%, -50%) scale(${0.8 + 0.2 * p})`,
                opacity: p,
                maxWidth: edge.labelMaxWidth,
                padding: "6px 16px",
                borderRadius: 999,
                background: c.accent,
                color: c.onAccent,
                fontSize: 21,
                fontWeight: 700,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                boxShadow: `0 8px 20px ${alpha("#000000", 0.12)}`,
              }}
            >
              {edge.label}
            </div>
          );
        })}

        {layout.nodes.map((node, i) => {
          const p = spring({
            frame: frame - cues[i],
            fps,
            config: { damping: 14, mass: 0.7 },
          });
          const hub = layout.layout === "radial" && i === 0;
          const isLatest = i === latest;
          const pulse =
            emphasis === "pulse" && isLatest
              ? pulseScale(frame, fps, cues[i] + 15, 0.04)
              : 1;
          const filled = hub || (emphasis === "highlight" && isLatest);
          return (
            <div
              key={node.id}
              style={{
                position: "absolute",
                left: node.x - node.w / 2,
                top: node.y - node.h / 2,
                width: node.w,
                height: node.h,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                padding: "10px 22px",
                boxSizing: "border-box",
                borderRadius: 28,
                background: filled ? c.primary : c.surfaceStrong,
                color: filled ? c.onPrimary : c.text,
                border: `2.5px solid ${isLatest ? c.accent : alpha(c.primary, 0.28)}`,
                boxShadow: c.shadow,
                opacity: Math.min(1, p * 1.3),
                transform: `scale(${(0.6 + 0.4 * p) * pulse})`,
              }}
            >
              <div
                style={{
                  fontSize: labelSize,
                  fontWeight: 700,
                  lineHeight: 1.25,
                  ...clampStyle(2),
                }}
              >
                {node.label}
              </div>
            </div>
          );
        })}
      </div>
    </SceneFrame>
  );
}

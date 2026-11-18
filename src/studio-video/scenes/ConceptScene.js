import React from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useVideo } from "../components/context.js";
import { IconOrb } from "../components/IconOrb.js";
import { Typewriter } from "../components/primitives.js";
import { SceneFrame, contentStart } from "../components/SceneFrame.js";
import { SceneHeading } from "../components/SceneHeading.js";
import { clampStyle, fitFontSize } from "../lib/text-fit.js";
import { SAFE } from "../theme.js";

const ORB = 460;

/** One key idea: icon orb on the start side, heading + explanation on the end side. */
export function ConceptScene({ scene, timing }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { theme, labels } = useVideo();
  const c = theme.colors;
  const start = contentStart(timing);
  const enter = scene.motion?.enter ?? "fade";

  // Degraded scenes (e.g. a diagram without nodes) still show their text here.
  const heading = scene.heading || scene.quote?.text || scene.stat?.label || "";
  const body = scene.body || (scene.bullets ?? []).join(" · ") || "";
  const textWidth = SAFE.width - ORB - 110;
  const headingLines = heading.length > 60 ? 3 : 2;
  const bodySize = fitFontSize(body, {
    maxWidth: textWidth,
    maxLines: 6,
    maxHeight: 330,
    maxSize: 40,
    minSize: 26,
    lineHeight: theme.bodyLineHeight,
  });
  const bodyIn = spring({
    frame: frame - start - 16,
    fps,
    config: { damping: 200 },
  });

  return (
    <SceneFrame scene={scene} timing={timing}>
      <IconOrb
        name={scene.icon}
        timing={timing}
        size={ORB}
        top={SAFE.top + (SAFE.height - ORB) / 2}
        pulse={scene.motion?.emphasis === "pulse"}
        style={{ insetInlineEnd: "auto", insetInlineStart: SAFE.x }}
      />
      <div
        style={{
          position: "absolute",
          insetInlineEnd: SAFE.x,
          top: SAFE.top,
          height: SAFE.height,
          width: textWidth,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 30,
        }}
      >
        <SceneHeading
          scene={scene}
          timing={timing}
          text={heading}
          eyebrow={labels.definition}
          width={textWidth}
          maxLines={headingLines}
          maxSize={80}
          minSize={42}
        />
        {body ? (
          <p
            style={{
              margin: 0,
              fontSize: bodySize,
              lineHeight: theme.bodyLineHeight,
              fontWeight: 400,
              color: c.textMuted,
              opacity: enter === "typewriter" ? 1 : bodyIn,
              transform:
                enter === "typewriter"
                  ? "none"
                  : `translateY(${(1 - bodyIn) * 18}px)`,
              ...clampStyle(6),
            }}
          >
            {enter === "typewriter" ? (
              <Typewriter
                text={body}
                start={start + 30}
                durationInFrames={Math.min(90, body.length * 0.8)}
                caret={false}
              />
            ) : (
              body
            )}
          </p>
        ) : null}
      </div>
    </SceneFrame>
  );
}

import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { STAGE } from "../theme.js";
import { useVideo } from "./context.js";

/**
 * Lays children out on a fixed 1920x1080 design stage, scaled (contain) and centered in the
 * composition. Scenes therefore use absolute pixel values and stay sharp at any output size.
 */
export function Stage({ children, style }) {
  const { width, height } = useVideoConfig();
  const { theme } = useVideo();
  const scale = Math.min(width / STAGE.width, height / STAGE.height);
  const left = (width - STAGE.width * scale) / 2;
  const top = (height - STAGE.height * scale) / 2;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        dir={theme.direction}
        lang={theme.language}
        style={{
          position: "absolute",
          left,
          top,
          width: STAGE.width,
          height: STAGE.height,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          direction: theme.direction,
          fontFamily: theme.fonts.body,
          color: theme.colors.text,
          ...style,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
}

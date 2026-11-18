import React from "react";
import { Composition } from "remotion";
import { sampleVideoProps } from "./fixtures/sample-props.js";
import { calculateLessonMetadata, lessonVideoDuration } from "./duration.js";
import { LessonVideo } from "./LessonVideo.js";
import { CourseBuildShowcase, SHOWCASE_DURATION, SHOWCASE_FPS } from "./showcase/CourseBuildShowcase.js";

/**
 * Size, fps and length come from the input props (VideoPropsSchema) via calculateMetadata, so a
 * render only passes inputProps; the explicit values below are only the Studio defaults.
 */
export function RemotionRoot() {
  return (
    <>
      <Composition
        id="LessonVideo"
        component={LessonVideo}
        defaultProps={sampleVideoProps.en}
        calculateMetadata={calculateLessonMetadata}
        width={1920}
        height={1080}
        fps={30}
        durationInFrames={lessonVideoDuration(sampleVideoProps.en)}
      />
      {/* Arabic / RTL preview of the same engine (Studio only). */}
      <Composition
        id="LessonVideoArabic"
        component={LessonVideo}
        defaultProps={sampleVideoProps.ar}
        calculateMetadata={calculateLessonMetadata}
        width={1920}
        height={1080}
        fps={30}
        durationInFrames={lessonVideoDuration(sampleVideoProps.ar)}
      />
      {/* Silent product showcase: building a course from scratch (npm run studio:showcase). */}
      <Composition
        id="StudioShowcase"
        component={CourseBuildShowcase}
        defaultProps={{ language: "en" }}
        width={1920}
        height={1080}
        fps={SHOWCASE_FPS}
        durationInFrames={SHOWCASE_DURATION}
      />
    </>
  );
}

export { RemotionRoot as Root, calculateLessonMetadata };

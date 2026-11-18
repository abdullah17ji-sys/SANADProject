import { describe, expect, it } from "vitest";
import {
  computeLessonVideoDuration,
  recommendedSceneFrames,
  sceneIndexAt,
  sceneTimeline,
  transitionOverlaps,
} from "../src/studio-video/lib/timing.js";
import {
  calculateLessonMetadata,
  lessonVideoDuration,
} from "../src/studio-video/duration.js";
import { sampleVideoProps } from "../src/studio-video/fixtures/sample-props.js";
import { VideoPropsSchema } from "../src/lib/studio/schemas.js";

const scene = (durationInFrames, transition = "fade", words = []) => ({
  durationInFrames,
  motion: { enter: "fade", emphasis: "none", transition },
  words,
});

describe("transition overlaps", () => {
  it("uses transitionFrames between scenes and none for hard cuts", () => {
    const props = {
      fps: 30,
      transitionFrames: 12,
      scenes: [
        scene(100),
        scene(100, "slide"),
        scene(100, "none"),
        scene(100, "wipe"),
      ],
    };
    expect(transitionOverlaps(props)).toEqual([12, 0, 12]);
  });

  it("never exceeds half of either neighbouring scene", () => {
    const props = {
      fps: 30,
      transitionFrames: 30,
      scenes: [scene(100), scene(20), scene(100)],
    };
    expect(transitionOverlaps(props)).toEqual([10, 10]);
    const [, middle] = sceneTimeline(props);
    expect(middle.overlapIn + middle.overlapOut).toBeLessThanOrEqual(
      middle.durationInFrames,
    );
  });

  it("defaults to 12 frames and clamps out-of-range values", () => {
    expect(transitionOverlaps({ scenes: [scene(100), scene(100)] })).toEqual([
      12,
    ]);
    expect(
      transitionOverlaps({
        transitionFrames: 99,
        scenes: [scene(100), scene(100)],
      }),
    ).toEqual([30]);
    expect(
      transitionOverlaps({
        transitionFrames: -5,
        scenes: [scene(100), scene(100)],
      }),
    ).toEqual([0]);
  });
});

describe("lessonVideoDuration", () => {
  it("is the sum of scene durations minus the overlaps", () => {
    const props = {
      fps: 30,
      transitionFrames: 12,
      scenes: [scene(90), scene(120), scene(60, "none"), scene(150)],
    };
    expect(lessonVideoDuration(props)).toBe(90 + 120 + 60 + 150 - 12 - 0 - 12);
    expect(computeLessonVideoDuration(props)).toBe(lessonVideoDuration(props));
  });

  it("handles a single scene and degenerate input", () => {
    expect(lessonVideoDuration({ scenes: [scene(45)] })).toBe(45);
    expect(lessonVideoDuration({ scenes: [] })).toBe(1);
    expect(lessonVideoDuration({})).toBe(1);
    expect(lessonVideoDuration({ scenes: [{ durationInFrames: 0 }] })).toBe(1);
  });

  it("matches the end of the last scene on the timeline", () => {
    const props = sampleVideoProps.en;
    const timeline = sceneTimeline(props);
    const last = timeline[timeline.length - 1];
    expect(last.from + last.durationInFrames).toBe(lessonVideoDuration(props));
  });
});

describe("sceneTimeline", () => {
  it("places scenes back to back with overlaps", () => {
    const props = {
      fps: 30,
      transitionFrames: 10,
      scenes: [scene(100), scene(80), scene(60, "none")],
    };
    const t = sceneTimeline(props);
    expect(t.map((s) => s.from)).toEqual([0, 90, 170]);
    expect(t.map((s) => [s.overlapIn, s.overlapOut])).toEqual([
      [0, 10],
      [10, 0],
      [0, 0],
    ]);
  });

  it("starts narration after the incoming transition when the scene has room", () => {
    const words = [{ text: "hi", startMs: 0, endMs: 1000 }];
    const props = {
      fps: 30,
      transitionFrames: 12,
      scenes: [scene(100), scene(100, "fade", words)],
    };
    expect(sceneTimeline(props)[1].audioFrom).toBe(12);
  });

  it("starts narration earlier rather than cutting known speech", () => {
    // 3.2 s of speech in a 100-frame scene: only 4 frames of slack.
    const words = [{ text: "long", startMs: 0, endMs: 3200 }];
    const props = {
      fps: 30,
      transitionFrames: 12,
      scenes: [scene(100), scene(100, "fade", words)],
    };
    expect(sceneTimeline(props)[1].audioFrom).toBe(4);
  });

  it("finds the scene that owns a frame", () => {
    const t = sceneTimeline({
      fps: 30,
      transitionFrames: 10,
      scenes: [scene(100), scene(80), scene(60)],
    });
    expect(sceneIndexAt(t, 0)).toBe(0);
    expect(sceneIndexAt(t, 89)).toBe(0);
    expect(sceneIndexAt(t, 90)).toBe(1);
    expect(sceneIndexAt(t, 500)).toBe(2);
  });
});

describe("recommendedSceneFrames", () => {
  it("covers audio, tail and the incoming transition", () => {
    expect(
      recommendedSceneFrames({
        audioMs: 4000,
        fps: 30,
        transitionFrames: 12,
        tailMs: 500,
      }),
    ).toBe(135 + 12);
  });

  it("enforces a minimum length", () => {
    expect(recommendedSceneFrames({ audioMs: 0, fps: 30 })).toBe(75);
  });
});

describe("Root metadata + fixtures", () => {
  it("sizes the composition from props", () => {
    const meta = calculateLessonMetadata({
      props: { ...sampleVideoProps.ar, width: 1280, height: 720, fps: 25 },
    });
    expect(meta).toMatchObject({ width: 1280, height: 720, fps: 25 });
    expect(meta.durationInFrames).toBe(
      lessonVideoDuration(sampleVideoProps.ar),
    );
  });

  it("falls back to 1080p30 for missing values", () => {
    expect(calculateLessonMetadata({ props: { scenes: [] } })).toEqual({
      durationInFrames: 1,
      fps: 30,
      width: 1920,
      height: 1080,
    });
  });

  it.each(["en", "ar"])(
    "sample props (%s) are valid VideoProps covering every scene type",
    (lang) => {
      const props = sampleVideoProps[lang];
      expect(VideoPropsSchema.safeParse(props).success).toBe(true);
      const types = new Set(props.scenes.map((s) => s.type));
      for (const t of [
        "title",
        "bullets",
        "concept",
        "diagram",
        "code",
        "quote",
        "stat",
        "comparison",
        "timeline",
        "summary",
        "outro",
      ]) {
        expect(types.has(t)).toBe(true);
      }
      expect(props.direction).toBe(lang === "ar" ? "rtl" : "ltr");
      for (const s of props.scenes) {
        expect(s.audioUrl).toBe("");
        expect(s.words.length).toBeGreaterThan(0);
        const lastEnd = s.words[s.words.length - 1].endMs;
        // Speech fits inside the scene after the incoming transition.
        expect(
          (lastEnd / 1000) * props.fps + props.transitionFrames,
        ).toBeLessThanOrEqual(s.durationInFrames);
      }
    },
  );
});

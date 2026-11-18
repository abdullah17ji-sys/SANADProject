import { describe, it, expect } from "vitest";
import {
  DEFAULT_TRANSITION_FRAMES,
  NARRATION_TAIL_MS,
  narrationFromMedia,
  sceneDurationInFrames,
  toVideoProps,
  totalDurationInFrames,
  videoFileName,
  videoStoragePath,
} from "@/lib/studio/video/props";
import { VideoPropsSchema } from "@/lib/studio/schemas";
import {
  formatDuration,
  lessonVideoState,
  narrationState,
  renderPhase,
} from "@/lib/studio/video/status";
import enMessages from "@/lib/i18n/messages/studio/en/video.json";
import arMessages from "@/lib/i18n/messages/studio/ar/video.json";

const storyboard = {
  title: "Variables in Python",
  scenes: [
    { id: "s1", type: "title", narration: "Welcome to variables.", heading: "Variables", durationHintSec: 5 },
    {
      id: "s2",
      type: "bullets",
      narration: "Three things to know.",
      heading: "Key ideas",
      bullets: ["Names", "Values", "Types"],
      durationHintSec: 10,
    },
    { id: "s3", type: "outro", narration: "See you next time.", heading: "Thanks", durationHintSec: 4 },
  ],
};

const project = { title: "Python 101", language: "en", settings: {} };
const lesson = { title: "Variables", storyboard };

const words = [
  { text: "Welcome", startMs: 0, endMs: 400 },
  { text: "to", startMs: 450, endMs: 520 },
];

describe("sceneDurationInFrames", () => {
  it("uses the audio duration plus the tail pause and the incoming transition", () => {
    expect(sceneDurationInFrames({ durationMs: 3000, durationHintSec: 8, fps: 30, overlapIn: 12 })).toBe(
      Math.ceil(((3000 + NARRATION_TAIL_MS) / 1000) * 30) + 12,
    );
  });

  it("falls back to durationHintSec without audio", () => {
    expect(sceneDurationInFrames({ durationMs: null, durationHintSec: 6, fps: 30, overlapIn: 0 })).toBe(180);
  });

  it("never goes below the minimum scene length", () => {
    expect(sceneDurationInFrames({ durationMs: 10, fps: 30, overlapIn: 0 })).toBe(60);
  });
});

describe("toVideoProps", () => {
  it("builds valid props with narration timings, urls and words", () => {
    const res = toVideoProps({
      project,
      lesson,
      narration: [
        { sceneId: "s1", url: "https://x/s1.mp3", durationMs: 2000, words },
        { sceneId: "s2", url: "https://x/s2.mp3", durationMs: 9000, words: [] },
        { sceneId: "s3", url: "https://x/s3.mp3", durationMs: 1500, words: [] },
      ],
    });
    expect(res.ok).toBe(true);
    expect(VideoPropsSchema.safeParse(res.props).success).toBe(true);
    expect(res.stats).toEqual({ scenes: 3, narrated: 3, silent: [] });
    const [s1, s2, s3] = res.props.scenes;
    expect(s1.audioUrl).toBe("https://x/s1.mp3");
    expect(s1.words).toEqual(words);
    expect(s1.durationInFrames).toBe(Math.ceil(2.7 * 30)); // first scene: nothing to wait for
    expect(s2.durationInFrames).toBe(Math.ceil(9.7 * 30) + DEFAULT_TRANSITION_FRAMES);
    expect(s3.durationInFrames).toBe(Math.ceil(2.2 * 30) + DEFAULT_TRANSITION_FRAMES);
    expect(res.props.title).toBe("Variables in Python");
    expect(res.props.fps).toBe(30);
    expect(res.props.width).toBe(1920);
    expect(res.props.height).toBe(1080);
  });

  it("total duration = sum of scenes minus transition overlaps", () => {
    const res = toVideoProps({ project, lesson, transitionFrames: 10 });
    const sum = res.props.scenes.reduce((a, s) => a + s.durationInFrames, 0);
    expect(totalDurationInFrames(res.props)).toBe(sum - 2 * 10);
    // the overlap added to entering scenes means total = pure content time
    expect(totalDurationInFrames(res.props)).toBe((5 + 10 + 4) * 30);
  });

  it("hard cuts (transition none) add no overlap", () => {
    const cut = {
      ...storyboard,
      scenes: storyboard.scenes.map((sc, i) =>
        i === 1 ? { ...sc, motion: { enter: "fade", emphasis: "none", transition: "none" } } : sc,
      ),
    };
    const res = toVideoProps({ project, lesson: { ...lesson, storyboard: cut } });
    expect(res.props.scenes[1].durationInFrames).toBe(10 * 30);
    expect(res.props.scenes[2].durationInFrames).toBe(4 * 30 + DEFAULT_TRANSITION_FRAMES);
    const sum = res.props.scenes.reduce((a, sc) => a + sc.durationInFrames, 0);
    expect(totalDurationInFrames(res.props)).toBe(sum - DEFAULT_TRANSITION_FRAMES);
  });

  it("produces a silent preview when narration is missing", () => {
    const res = toVideoProps({
      project,
      lesson,
      narration: [{ sceneId: "s2", url: "https://x/s2.mp3", durationMs: 4000, words }],
    });
    expect(res.ok).toBe(true);
    expect(res.stats.narrated).toBe(1);
    expect(res.stats.silent).toEqual(["s1", "s3"]);
    expect(res.props.scenes[0].audioUrl).toBe("");
    expect(res.props.scenes[0].words).toEqual([]);
    expect(res.props.scenes[0].durationInFrames).toBe(5 * 30);
    expect(res.props.scenes[2].durationInFrames).toBe(4 * 30 + DEFAULT_TRANSITION_FRAMES);
  });

  it("keeps audio timing but no url when a row has no signed url", () => {
    const res = toVideoProps({
      project,
      lesson,
      narration: [{ sceneId: "s1", url: "", durationMs: 2000, words }],
    });
    expect(res.props.scenes[0].audioUrl).toBe("");
    expect(res.props.scenes[0].words).toEqual([]);
    expect(res.props.scenes[0].durationInFrames).toBe(Math.ceil(2.7 * 30));
  });

  it("drops malformed word timings and sorts them", () => {
    const res = toVideoProps({
      project,
      lesson,
      narration: [
        {
          sceneId: "s1",
          url: "u",
          durationMs: 1000,
          words: [
            { text: "b", startMs: 500, endMs: 600 },
            { text: "a", startMs: 0, endMs: 100 },
            { text: "", startMs: 0, endMs: 1 },
            { text: "bad", startMs: 200, endMs: 100 },
            null,
          ],
        },
      ],
    });
    expect(res.props.scenes[0].words.map((w) => w.text)).toEqual(["a", "b"]);
  });

  it("is rtl for Arabic and ltr for English", () => {
    expect(toVideoProps({ project: { ...project, language: "ar" }, lesson }).props.direction).toBe("rtl");
    expect(toVideoProps({ project: { ...project, language: "ar" }, lesson }).props.language).toBe("ar");
    expect(toVideoProps({ project, lesson }).props.direction).toBe("ltr");
  });

  it("fills brand defaults and honours project brand + video settings", () => {
    const defaults = toVideoProps({ project, lesson }).props;
    expect(defaults.brand.primaryColor).toBe("#1f5c4a");
    expect(defaults.captions).toBe(true);

    const custom = toVideoProps({
      project: {
        ...project,
        settings: {
          brand: { primaryColor: "#112233", academyName: "SANAD Academy" },
          video: { fps: 25, width: 1280, height: 720, captions: false },
        },
      },
      lesson,
    }).props;
    expect(custom.brand.primaryColor).toBe("#112233");
    expect(custom.brand.accentColor).toBe("#e8b04b");
    expect(custom.brand.academyName).toBe("SANAD Academy");
    expect(custom.fps).toBe(25);
    expect([custom.width, custom.height]).toEqual([1280, 720]);
    expect(custom.captions).toBe(false);
  });

  it("falls back to default settings when settings are corrupt", () => {
    const res = toVideoProps({ project: { ...project, settings: { brand: { primaryColor: "red" } } }, lesson });
    expect(res.ok).toBe(true);
    expect(res.props.brand.primaryColor).toBe("#1f5c4a");
  });

  it("clamps transitionFrames and lets fps be overridden", () => {
    const res = toVideoProps({ project, lesson, fps: 60, transitionFrames: 99 });
    expect(res.props.transitionFrames).toBe(30);
    expect(res.props.fps).toBe(60);
  });

  it("rejects a missing or invalid storyboard", () => {
    expect(toVideoProps({ project, lesson: { title: "x", storyboard: null } })).toMatchObject({
      ok: false,
      reason: "invalid",
    });
    expect(toVideoProps({ project, lesson: { storyboard: { title: "x", scenes: [] } } }).ok).toBe(false);
    expect(toVideoProps({}).ok).toBe(false);
  });
});

describe("narrationFromMedia", () => {
  const rows = [
    {
      kind: "narration",
      status: "ready",
      scene_id: "s1",
      storage_path: "p/a-old.mp3",
      duration_ms: 1000,
      meta: { words },
      updated_at: "2026-01-01T00:00:00Z",
    },
    {
      kind: "narration",
      status: "ready",
      scene_id: "s1",
      storage_path: "p/a-new.mp3",
      duration_ms: 2000,
      meta: { alignment: { words } },
      updated_at: "2026-02-01T00:00:00Z",
    },
    { kind: "narration", status: "failed", scene_id: "s2", storage_path: "p/b.mp3", duration_ms: 1 },
    { kind: "video", status: "ready", scene_id: "s3", storage_path: "p/v.mp4" },
  ];

  it("keeps the newest ready row per scene with its signed url and words", () => {
    const out = narrationFromMedia(rows, new Map([["p/a-new.mp3", "https://signed/new"]]));
    expect(out).toEqual([{ sceneId: "s1", url: "https://signed/new", durationMs: 2000, words }]);
  });

  it("skips unsigned rows unless keepTiming is set", () => {
    expect(narrationFromMedia(rows, new Map())).toEqual([]);
    expect(narrationFromMedia(rows, new Map(), { keepTiming: true })).toEqual([
      { sceneId: "s1", url: "", durationMs: 2000, words },
    ]);
  });
});

describe("file helpers", () => {
  it("builds the storage path under the project folder", () => {
    expect(videoStoragePath("p", "l", "j")).toBe("p/video/l-j.mp4");
  });

  it("makes safe download names", () => {
    expect(videoFileName('Intro: "what/why"?')).toBe("Intro what why.mp4");
    expect(videoFileName("المتغيرات في بايثون")).toBe("المتغيرات في بايثون.mp4");
    expect(videoFileName("   ")).toBe("lesson.mp4");
  });
});

describe("status helpers", () => {
  it("derives the lesson badge", () => {
    expect(lessonVideoState({ storyboardReady: false })).toBe("not_ready");
    expect(lessonVideoState({ storyboardReady: true })).toBe("ready");
    expect(lessonVideoState({ storyboardReady: true, job: { status: "queued" } })).toBe("queued");
    expect(lessonVideoState({ storyboardReady: true, job: { status: "running" }, video: {} })).toBe("running");
    expect(lessonVideoState({ storyboardReady: true, job: { status: "failed" } })).toBe("failed");
    expect(lessonVideoState({ storyboardReady: true, job: { status: "succeeded" }, video: {} })).toBe("rendered");
    expect(lessonVideoState({ storyboardReady: true, job: { status: "failed" }, video: {} })).toBe("rendered");
  });

  it("maps progress to a phase", () => {
    expect(renderPhase(0)).toBe("preparing");
    expect(renderPhase(50)).toBe("rendering");
    expect(renderPhase(95)).toBe("uploading");
  });

  it("formats durations", () => {
    expect(formatDuration(83_500)).toBe("1:24");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("0:00");
  });

  it("summarises narration coverage", () => {
    expect(narrationState(0, 3)).toBe("none");
    expect(narrationState(2, 3)).toBe("partial");
    expect(narrationState(3, 3)).toBe("complete");
  });
});

describe("video messages", () => {
  const keys = (obj, prefix = "") =>
    Object.entries(obj).flatMap(([k, v]) =>
      v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );

  it("has the same keys in English and Arabic", () => {
    expect(keys(arMessages).sort()).toEqual(keys(enMessages).sort());
  });
});

import { describe, expect, it } from "vitest";
import { icons } from "lucide-react";
import { SceneSchema, StoryboardSchema } from "@/lib/studio/schemas";
import {
  AI_MAX_SCENES,
  MOTION_EMPHASIS,
  MOTION_ENTER,
  MOTION_TRANSITION,
  PlannedStoryboardSchema,
  STALE_GENERATING_MS,
  SUGGESTED_ICONS,
  blankScene,
  cleanNarration,
  countWords,
  duplicateSceneAt,
  estimateSeconds,
  formatDuration,
  formatLineList,
  insertBlankScene,
  isGenerating,
  issueCode,
  issueScene,
  moveScene,
  normalizeScene,
  normalizeStoryboard,
  parseLineList,
  resolveIcon,
  sceneProblems,
  storyboardStats,
  toKey,
  totalSeconds,
  validateStoryboard,
  withTypeDefaults,
  withUniqueIds,
} from "@/lib/studio/storyboard/model";
import { SCENE_ICONS } from "@/components/studio/storyboard/icons";

const isIcon = (name) => Object.hasOwn(icons, name);
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

const scene = (patch) => ({ id: "s1", type: "concept", heading: "H", body: "B", narration: "Hello there.", ...patch });

describe("timing", () => {
  it("counts English and Arabic words, ignoring symbols", () => {
    expect(countWords("Hello, world! — it's 2026.")).toBe(4);
    expect(countWords("مرحبًا بكم في الدرس الأول")).toBe(5);
    expect(countWords("  ")).toBe(0);
  });

  it("estimates seconds at the language pace, clamped to the schema range", () => {
    expect(estimateSeconds(words(150), "en")).toBe(61);
    expect(estimateSeconds(words(130), "ar")).toBe(61);
    expect(estimateSeconds("", "en")).toBe(2);
    expect(estimateSeconds(words(1000), "en")).toBe(120);
  });

  it("sums and formats durations", () => {
    expect(totalSeconds([{ durationHintSec: 8 }, { durationHintSec: 12 }])).toBe(20);
    expect(formatDuration(125)).toBe("2:05");
    expect(storyboardStats(null)).toEqual({ sceneCount: 0, totalSec: 0 });
  });
});

describe("cleanNarration", () => {
  it("strips markdown, links, emoji and symbols but keeps sentences", () => {
    expect(cleanNarration("## Intro\n- **Bold** point 🚀\n- see [docs](http://x.y) and `code`")).toBe(
      "Intro Bold point see docs and code",
    );
    expect(cleanNarration("مرحبًا ، كيف حالك ؟")).toBe("مرحبًا، كيف حالك؟");
    expect(cleanNarration("Before ```js\nx()\n``` after")).toBe("Before after");
  });
});

describe("ids and icons", () => {
  it("turns text into schema-valid keys", () => {
    expect(toKey("Scene 1!")).toBe("scene-1");
    expect(toKey("مرحبا")).toBe("");
    expect(toKey("--a--b--")).toBe("a-b");
  });

  it("dedupes ids and fills missing ones", () => {
    const out = withUniqueIds([{ id: "s1" }, { id: "s1" }, { id: "" }, { id: "s2" }]);
    expect(out.map((s) => s.id)).toEqual(["s1", "s3", "s4", "s2"]);
  });

  it("resolves icon names to valid lucide names", () => {
    expect(resolveIcon("Lightbulb", isIcon)).toBe("Lightbulb");
    expect(resolveIcon("lightbulb", isIcon)).toBe("Lightbulb");
    expect(resolveIcon("shield-check", isIcon)).toBe("ShieldCheck");
    expect(resolveIcon("NotARealIcon", isIcon)).toBe("");
  });

  it("only suggests icons that exist, and the client map matches", () => {
    expect(SUGGESTED_ICONS.filter((n) => !isIcon(n))).toEqual([]);
    expect(new Set(SUGGESTED_ICONS).size).toBe(SUGGESTED_ICONS.length);
    expect(Object.keys(SCENE_ICONS).sort()).toEqual([...SUGGESTED_ICONS].sort());
  });

  it("keeps the motion option lists in sync with SceneSchema", () => {
    for (const enter of MOTION_ENTER) {
      expect(SceneSchema.shape.motion.safeParse({ enter }).success).toBe(true);
    }
    for (const emphasis of MOTION_EMPHASIS) {
      expect(SceneSchema.shape.motion.safeParse({ emphasis }).success).toBe(true);
    }
    for (const transition of MOTION_TRANSITION) {
      expect(SceneSchema.shape.motion.safeParse({ transition }).success).toBe(true);
    }
    expect(SceneSchema.shape.motion.safeParse({ enter: "spin" }).success).toBe(false);
  });
});

describe("normalizeScene", () => {
  it("repairs a diagram: ids from labels, edges by label, dangling edges dropped", () => {
    const s = normalizeScene({
      id: "d",
      type: "diagram",
      narration: "x",
      diagram: {
        nodes: [{ label: "Client" }, { id: "srv", label: "Server" }, { id: "srv", label: "Cache" }],
        edges: [{ from: "Client", to: "Server" }, { from: "srv", to: "nowhere" }, { from: "Client", to: "Server" }],
        layout: "diagonal",
      },
    });
    expect(s.diagram.nodes.map((n) => n.id)).toEqual(["client", "srv", "cache"]);
    expect(s.diagram.edges).toEqual([{ from: "client", to: "srv", label: "" }]);
    expect(s.diagram.layout).toBe("horizontal");
  });

  it("drops a diagram with fewer than two nodes", () => {
    expect(normalizeScene({ type: "diagram", diagram: { nodes: [{ label: "Only" }] } }).diagram).toBeUndefined();
  });

  it("keeps code highlights inside the snippet and lowercases the language", () => {
    const s = normalizeScene({ type: "code", code: { language: "JS", source: "a\nb\nc", highlight: [3, 1, 9, 3, "2"] } });
    expect(s.code).toEqual({ language: "js", source: "a\nb\nc", highlight: [1, 2, 3] });
  });

  it("parses stat values and converts unknown types to concept", () => {
    expect(normalizeScene({ type: "stat", stat: { value: "1,250+", label: "users" } }).stat.value).toBe(1250);
    expect(normalizeScene({ type: "stat", stat: { value: "many", label: "users" } }).stat).toBeUndefined();
    expect(normalizeScene({ type: "hologram" }).type).toBe("concept");
  });

  it("clips long text, re-estimates timing and defaults motion", () => {
    const s = normalizeScene({ type: "bullets", heading: "h".repeat(400), bullets: ["a", "", "b", 3, "c", "d", "e", "f", "g"], narration: words(150), motion: { enter: "spin" } }, { language: "en" });
    expect(s.heading.length).toBeLessThanOrEqual(160);
    expect(s.bullets).toEqual(["a", "b", "3", "c", "d", "e"]);
    expect(s.durationHintSec).toBe(61);
    expect(s.motion).toEqual({ enter: "fade", emphasis: "none", transition: "fade" });
    expect(SceneSchema.safeParse({ ...s, id: "s1" }).success).toBe(true);
  });

  it("accepts string steps and a bare quote string", () => {
    const s = normalizeScene({ type: "timeline", steps: ["One", { title: "Two", description: "d" }], quote: "To be" });
    expect(s.steps).toEqual([{ label: "One", detail: "" }, { label: "Two", detail: "d" }]);
    expect(s.quote).toEqual({ text: "To be", author: "" });
  });
});

describe("normalizeStoryboard + validation", () => {
  const plannerLike = {
    title: "",
    scenes: [
      { id: "s1", type: "title", heading: "Intro", narration: "Hi" },
      ...Array.from({ length: 22 }, (_, i) => ({ id: "dup", type: "concept", heading: `C${i}`, body: "b", narration: "text" })),
      { id: "end", type: "outro", heading: "Bye", narration: "Bye" },
    ],
  };

  it("caps the scene count but keeps the closing scene, with unique ids", () => {
    const sb = normalizeStoryboard(plannerLike, { fallbackTitle: "Lesson", maxScenes: AI_MAX_SCENES });
    expect(sb.title).toBe("Lesson");
    expect(sb.scenes).toHaveLength(AI_MAX_SCENES);
    expect(sb.scenes.at(-1).type).toBe("outro");
    expect(new Set(sb.scenes.map((s) => s.id)).size).toBe(AI_MAX_SCENES);
    expect(PlannedStoryboardSchema.safeParse(sb).success).toBe(true);
  });

  it("requires 8+ scenes from the planner", () => {
    const sb = normalizeStoryboard({ title: "T", scenes: plannerLike.scenes.slice(0, 3) });
    expect(PlannedStoryboardSchema.safeParse(sb).success).toBe(false);
  });

  it("reports what each scene type is missing", () => {
    expect(sceneProblems({ type: "bullets", heading: "H", bullets: ["one"] }).map((p) => p.code)).toEqual(["bullets_required"]);
    expect(sceneProblems({ type: "comparison", left: { title: "A", points: ["x"] } }).map((p) => p.code)).toEqual(["comparison_required"]);
    expect(sceneProblems({ type: "diagram", diagram: { nodes: [{ id: "a" }, { id: "b" }], edges: [{ from: "a", to: "z" }] } }).map((p) => p.code)).toEqual(["diagram_bad_edge"]);
    expect(sceneProblems({ type: "summary", steps: [{ label: "a" }, { label: "b" }] })).toEqual([]);
    expect(sceneProblems({ type: "outro", heading: "" }).map((p) => p.code)).toEqual(["heading_required"]);
  });

  it("validates an edited storyboard and keeps narration as typed", () => {
    const ok = validateStoryboard({
      title: "Video",
      scenes: [scene({ id: "a", narration: "Say **this** exactly." }), scene({ id: "b" })],
    });
    expect(ok.ok).toBe(true);
    expect(ok.storyboard.scenes[0].narration).toBe("Say **this** exactly.");
    expect(StoryboardSchema.safeParse(ok.storyboard).success).toBe(true);
  });

  it("returns issues with scene paths for invalid edits", () => {
    const bad = validateStoryboard({
      title: "Video",
      scenes: [scene({ narration: "" }), scene({ id: "b", type: "code" })],
    });
    expect(bad.ok).toBe(false);
    const coded = bad.issues.map((i) => [issueScene(i), issueCode(i)]);
    expect(coded).toContainEqual([0, "narration_required"]);
    expect(coded).toContainEqual([1, "code_required"]);
  });

  it("flags a storyboard with too few scenes and no title", () => {
    const bad = validateStoryboard({ title: "", scenes: [scene()] });
    const codes = bad.issues.map(issueCode);
    expect(codes).toContain("scene_count");
    expect(codes).toContain("title_required");
  });
});

describe("editor helpers", () => {
  const scenes = [scene({ id: "s1" }), scene({ id: "s2", type: "title" }), scene({ id: "s3", type: "outro" })];

  it("moves, duplicates and inserts with fresh ids", () => {
    expect(moveScene(scenes, 0, 2).map((s) => s.id)).toEqual(["s2", "s3", "s1"]);
    expect(moveScene(scenes, 0, -5)).toEqual(scenes);
    const dup = duplicateSceneAt(scenes, 0);
    expect(dup.map((s) => s.id)).toEqual(["s1", "s4", "s2", "s3"]);
    expect(dup[1]).not.toBe(dup[0]);
    const ins = insertBlankScene(scenes, -1, "diagram");
    expect(ins[0]).toMatchObject({ id: "s4", type: "diagram" });
    expect(ins[0].diagram.nodes).toHaveLength(2);
  });

  it("adds the structure a new type needs without losing text", () => {
    const next = withTypeDefaults(scene({ heading: "Keep" }), "comparison");
    expect(next.heading).toBe("Keep");
    expect(next.left).toEqual({ title: "", points: [""] });
    expect(withTypeDefaults(scene(), "timeline").steps).toHaveLength(2);
    expect(blankScene("code", "s9").code).toEqual({ language: "text", source: "", highlight: [] });
  });

  it("parses and formats highlighted line lists", () => {
    expect(parseLineList("2, 4-6 ,x, 0, 9-8")).toEqual([2, 4, 5, 6, 8, 9]);
    expect(formatLineList([6, 2, 4, 5])).toBe("2, 4-6");
  });

  it("treats an old 'generating' row as interrupted", () => {
    const now = Date.parse("2026-11-18T10:00:00Z");
    const at = (ms) => new Date(now - ms).toISOString();
    expect(isGenerating({ storyboardStatus: "generating", updatedAt: at(1000) }, now)).toBe(true);
    expect(isGenerating({ storyboardStatus: "generating", updatedAt: at(STALE_GENERATING_MS + 1) }, now)).toBe(false);
    expect(isGenerating({ storyboardStatus: "ready", updatedAt: at(0) }, now)).toBe(false);
  });
});

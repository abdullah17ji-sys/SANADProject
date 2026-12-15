import { describe, expect, it } from "vitest";
import {
  mapWithConcurrency,
  narrationHash,
  narrationPath,
  neighbourText,
  planNarration,
  summarizeNarration,
} from "@/lib/studio/voice/plan";
import { filterVoices, previewFor, voiceFacets } from "@/components/studio/voice/filter";
import { formatDuration } from "@/components/studio/voice/format";

const voice = { voiceId: "v1", modelId: "eleven_multilingual_v2", stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1 };
const scenes = [
  { id: "s1", narration: "One." },
  { id: "s2", narration: "Two." },
  { id: "s3", narration: "Three." },
];
const row = (sceneId, extra = {}) => ({
  id: `row-${sceneId}`,
  scene_id: sceneId,
  status: "ready",
  storage_path: `p/narration/l/${sceneId}.mp3`,
  duration_ms: 1000,
  source_hash: narrationHash(scenes.find((s) => s.id === sceneId)?.narration ?? "x", voice, "ar"),
  ...extra,
});

describe("narrationHash", () => {
  it("is stable and changes with text, voice settings, model and language", () => {
    const h = narrationHash("Hello", voice, "en");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(narrationHash("Hello ", voice, "en")).toBe(h); // trimmed
    expect(narrationHash("Hello!", voice, "en")).not.toBe(h);
    expect(narrationHash("Hello", { ...voice, speed: 1.1 }, "en")).not.toBe(h);
    expect(narrationHash("Hello", { ...voice, modelId: "eleven_v3" }, "en")).not.toBe(h);
    expect(narrationHash("Hello", { ...voice, voiceId: "v2" }, "en")).not.toBe(h);
    expect(narrationHash("Hello", voice, "ar")).not.toBe(h);
  });
});

describe("narrationPath", () => {
  it("puts the project id first and an 8-char hash in the name", () => {
    expect(narrationPath("proj", "les", "s1", "abcdef0123456789")).toBe("proj/narration/les/s1-abcdef01.mp3");
  });
});

describe("planNarration", () => {
  it("skips up-to-date scenes and generates new ones", () => {
    const { items, stale } = planNarration(scenes, [row("s1"), row("s2")], { voice, language: "ar" });
    expect(items.map((i) => i.action)).toEqual(["skip", "skip", "generate"]);
    expect(items[2].row).toBeNull();
    expect(stale).toEqual([]);
  });

  it("regenerates everything with force, reusing existing rows", () => {
    const { items } = planNarration(scenes, [row("s1")], { voice, language: "ar", force: true });
    expect(items.every((i) => i.action === "generate")).toBe(true);
    expect(items[0].row.id).toBe("row-s1");
  });

  it("regenerates scenes whose text, voice or status changed", () => {
    const rows = [row("s1", { source_hash: "old" }), row("s2", { status: "failed" }), row("s3")];
    const { items } = planNarration(scenes, rows, { voice, language: "ar" });
    expect(items.map((i) => i.action)).toEqual(["generate", "generate", "skip"]);
  });

  it("flags rows of removed scenes and duplicate rows as stale", () => {
    const dup = row("s1", { id: "dup", status: "failed" });
    const gone = row("s9", { id: "gone" });
    const orphan = { id: "orphan", scene_id: null, status: "ready" };
    const { items, stale } = planNarration(scenes, [dup, row("s1"), gone, orphan], { voice, language: "ar" });
    expect(items[0].row.id).toBe("row-s1");
    expect(stale.map((r) => r.id).sort()).toEqual(["dup", "gone", "orphan"]);
  });
});

describe("summarizeNarration", () => {
  it("counts ready, outdated, failed and total duration", () => {
    const rows = [row("s1"), row("s2", { source_hash: "old", duration_ms: 2500 }), row("s3", { status: "failed" })];
    expect(summarizeNarration(scenes, rows, { voice, language: "ar" })).toEqual({
      total: 3,
      ready: 2,
      outdated: 1,
      failed: 1,
      generating: 0,
      durationMs: 3500,
    });
  });
});

describe("neighbourText", () => {
  it("returns previous and next narration, trimmed", () => {
    expect(neighbourText(scenes, 0)).toEqual({ previousText: "", nextText: "Two." });
    expect(neighbourText(scenes, 1)).toEqual({ previousText: "One.", nextText: "Three." });
    expect(neighbourText([{ narration: "abcdef" }, { narration: "x" }], 1, 3).previousText).toBe("def");
  });
});

describe("mapWithConcurrency", () => {
  it("never exceeds the limit and preserves order", async () => {
    let active = 0;
    let peak = 0;
    const out = await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5 * (8 - n)));
      active--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(peak).toBe(3);
  });

  it("handles an empty list", async () => {
    expect(await mapWithConcurrency([], 3, async () => 1)).toEqual([]);
  });
});

describe("voice library filters", () => {
  const voices = [
    { voiceId: "a", name: "Fahad", description: "Warm narrator", category: "premade", labels: { gender: "male", accent: "Saudi" }, languages: ["ar"], languagePreviews: [{ language: "ar", previewUrl: "ar.mp3" }], previewUrl: "a.mp3" },
    { voiceId: "b", name: "Rachel", description: "Calm", category: "premade", labels: { gender: "female", accent: "American" }, languages: ["en"], languagePreviews: [], previewUrl: "b.mp3" },
    { voiceId: "c", name: "Layla", description: "", category: "cloned", labels: { gender: "female", accent: "Egyptian" }, languages: ["ar", "en"], languagePreviews: [], previewUrl: "" },
  ];

  it("builds facets", () => {
    expect(voiceFacets(voices)).toEqual({
      languages: ["ar", "en"],
      genders: ["female", "male"],
      accents: ["american", "egyptian", "saudi"],
    });
  });

  it("filters by language, gender, accent and search", () => {
    expect(filterVoices(voices, { language: "ar" }).map((v) => v.voiceId)).toEqual(["a", "c"]);
    expect(filterVoices(voices, { gender: "female", language: "all" }).map((v) => v.voiceId)).toEqual(["b", "c"]);
    expect(filterVoices(voices, { accent: "saudi" }).map((v) => v.voiceId)).toEqual(["a"]);
    expect(filterVoices(voices, { search: "CALM" }).map((v) => v.voiceId)).toEqual(["b"]);
  });

  it("floats voices of the course language first", () => {
    expect(filterVoices(voices, { preferLanguage: "en" }).map((v) => v.voiceId)).toEqual(["b", "c", "a"]);
  });

  it("prefers the course-language sample", () => {
    expect(previewFor(voices[0], "ar")).toBe("ar.mp3");
    expect(previewFor(voices[0], "en")).toBe("a.mp3");
    expect(previewFor(voices[2], "ar")).toBe("");
  });
});

describe("formatDuration", () => {
  it("formats minutes and hours", () => {
    expect(formatDuration(83_500, "en")).toBe("1:24");
    expect(formatDuration(3_725_000, "en")).toBe("1:02:05");
    expect(formatDuration(0, "en")).toBe("0:00");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/studio/config", () => ({
  getStudioConfig: () => config,
  hasElevenLabs: () => Boolean(config.ELEVENLABS_API_KEY),
}));
vi.mock("@/repositories/studio-repository", () => ({
  STUDIO_BUCKET: "studio-media",
  studioSession: vi.fn(),
  getStudioLesson: vi.fn(),
  getStudioProject: vi.fn(),
  listStudioLessons: vi.fn(),
  updateStudioProject: vi.fn(),
}));
vi.mock("@/lib/elevenlabs/client", async (importOriginal) => ({
  ...(await importOriginal()),
  textToSpeechWithTimestamps: vi.fn(),
  textToSpeechStream: vi.fn(),
  listVoices: vi.fn(),
}));
// In-memory studio_media.
vi.mock("@/lib/studio/voice/media", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    selectLessonNarration: vi.fn(async (_s, lessonId) => ({ rows: db.filter((r) => r.lesson_id === lessonId), error: null })),
    selectProjectNarration: vi.fn(async (_s, projectId) => ({ rows: db.filter((r) => r.project_id === projectId), error: null })),
    insertNarrationRows: vi.fn(async (_s, rows) => {
      const created = rows.map((r, i) => ({ id: `new-${db.length + i}`, storage_path: null, source_hash: null, meta: {}, ...r }));
      db.push(...created);
      return { rows: created, error: null };
    }),
    markNarrationRows: vi.fn(async (_s, ids, patch) => {
      for (const r of db) if (ids.includes(r.id)) Object.assign(r, patch);
      return { error: null };
    }),
    updateNarrationRow: vi.fn(async (_s, id, patch) => {
      const r = db.find((x) => x.id === id);
      Object.assign(r, patch);
      return { row: r, error: null };
    }),
    deleteNarrationRows: vi.fn(async (_s, ids) => {
      db = db.filter((r) => !ids.includes(r.id));
      return { error: null };
    }),
  };
});

import {
  getStudioLesson,
  getStudioProject,
  listStudioLessons,
  studioSession,
  updateStudioProject,
} from "@/repositories/studio-repository";
import { ElevenLabsError, textToSpeechStream, textToSpeechWithTimestamps, listVoices } from "@/lib/elevenlabs/client";
import { narrationHash } from "@/lib/studio/voice/plan";
import {
  generateLessonNarration,
  getVoiceOverview,
  listLessonNarration,
  listVoiceLibrary,
  previewVoice,
  resetVoiceCache,
  sampleSentence,
  saveVoiceSettings,
  takePreviewSlot,
} from "@/lib/studio/voice/service";
import { readSettings } from "@/lib/studio/schemas";

var config;
var db;

const PROJECT = "11111111-1111-4111-8111-111111111111";
const LESSON = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";

const scene = (id, narration) => ({
  id,
  type: "concept",
  narration,
  heading: id,
  body: "",
  bullets: [],
  steps: [],
  icon: "",
  durationHintSec: 8,
  motion: { enter: "fade", emphasis: "none", transition: "fade" },
});

let storage;
let project;
let lesson;

function align(text, step = 0.1) {
  const characters = [...text];
  return {
    characters,
    character_start_times_seconds: characters.map((_, i) => i * step),
    character_end_times_seconds: characters.map((_, i) => (i + 1) * step),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  config = {
    ELEVENLABS_API_KEY: "xi-test",
    ELEVENLABS_BASE_URL: "https://api.elevenlabs.io",
    ELEVENLABS_MODEL_ID: "eleven_multilingual_v2",
    ELEVENLABS_DEFAULT_VOICE_ID: "",
    ELEVENLABS_OUTPUT_FORMAT: "mp3_44100_128",
  };
  db = [];
  storage = {
    upload: vi.fn(async () => ({ data: {}, error: null })),
    remove: vi.fn(async () => ({ data: [], error: null })),
    createSignedUrls: vi.fn(async (paths) => ({
      data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}`, error: null })),
      error: null,
    })),
  };
  const supabase = { storage: { from: vi.fn(() => storage) } };
  studioSession.mockResolvedValue({ supabase, user: { id: USER } });
  project = {
    id: PROJECT,
    title: "Intro to SQL",
    language: "ar",
    settings: readSettings({ voice: { voiceId: "voiceA", voiceName: "Fahad" } }),
  };
  lesson = {
    id: LESSON,
    projectId: PROJECT,
    title: "Lesson 1",
    moduleKey: "m1",
    position: 0,
    storyboardStatus: "ready",
    storyboard: {
      title: "Lesson 1",
      scenes: [scene("s1", "مرحبًا بكم في الدرس"), scene("s2", "سنتعلم اليوم الاستعلامات"), scene("s3", "إلى اللقاء")],
    },
  };
  getStudioProject.mockImplementation(async (id) => (id === PROJECT ? project : null));
  getStudioLesson.mockImplementation(async (id) => (id === LESSON ? lesson : null));
  listStudioLessons.mockResolvedValue([lesson]);
  textToSpeechWithTimestamps.mockImplementation(async ({ text }) => ({
    audio: Buffer.from(`audio:${text}`),
    alignment: align(text),
    normalizedAlignment: null,
    durationMs: [...text].length * 100,
    requestId: "r",
  }));
  resetVoiceCache();
});

describe("generateLessonNarration", () => {
  it("voices every scene, uploads mp3s and saves word timings", async () => {
    const res = await generateLessonNarration(LESSON);
    expect(res).toMatchObject({ ok: true, generated: 3, skipped: 0, failed: 0 });
    expect(res.media.map((m) => m.sceneId)).toEqual(["s1", "s2", "s3"]);
    expect(res.media.every((m) => m.status === "ready")).toBe(true);
    expect(res.media[0].words.map((w) => w.text)).toEqual(["مرحبًا", "بكم", "في", "الدرس."]);
    expect(res.media[0].durationMs).toBe(20 * 100); // 19 characters + the final full stop added for a natural pause

    const [path, body, opts] = storage.upload.mock.calls[0];
    expect(path).toMatch(new RegExp(`^${PROJECT}/narration/${LESSON}/s1-[0-9a-f]{8}\\.mp3$`));
    expect(Buffer.isBuffer(body)).toBe(true);
    expect(opts).toMatchObject({ contentType: "audio/mpeg", upsert: true });

    // Neighbour scenes give prosody context; language + voice settings are passed through.
    const middle = textToSpeechWithTimestamps.mock.calls.find((c) => c[0].text.startsWith("سنتعلم"))[0];
    expect(middle).toMatchObject({
      voiceId: "voiceA",
      modelId: "eleven_multilingual_v2",
      previousText: "مرحبًا بكم في الدرس.",
      nextText: "إلى اللقاء.",
      languageCode: "ar",
      voiceSettings: { stability: 0.5, similarity_boost: 0.75, style: 0, speed: 1 },
    });
    expect(db[0].source_hash).toBe(narrationHash("مرحبًا بكم في الدرس", project.settings.voice, "ar"));
  });

  it("skips unchanged scenes on the second run and only re-voices edited ones", async () => {
    await generateLessonNarration(LESSON);
    textToSpeechWithTimestamps.mockClear();
    storage.remove.mockClear();

    lesson.storyboard.scenes[1] = scene("s2", "نص جديد للمشهد الثاني");
    const res = await generateLessonNarration(LESSON);
    expect(res).toMatchObject({ ok: true, generated: 1, skipped: 2 });
    expect(textToSpeechWithTimestamps).toHaveBeenCalledTimes(1);
    // The superseded file of s2 is removed.
    expect(storage.remove).toHaveBeenCalledWith([expect.stringMatching(/\/s2-[0-9a-f]{8}\.mp3$/)]);
  });

  it("re-voices everything with force", async () => {
    await generateLessonNarration(LESSON);
    textToSpeechWithTimestamps.mockClear();
    const res = await generateLessonNarration(LESSON, { force: true });
    expect(res.generated).toBe(3);
    expect(db).toHaveLength(3); // rows reused, not duplicated
  });

  it("removes rows and files of scenes that no longer exist", async () => {
    await generateLessonNarration(LESSON);
    storage.remove.mockClear();
    lesson.storyboard.scenes = lesson.storyboard.scenes.slice(0, 2);
    const res = await generateLessonNarration(LESSON);
    expect(res.media.map((m) => m.sceneId)).toEqual(["s1", "s2"]);
    expect(db.map((r) => r.scene_id)).toEqual(["s1", "s2"]);
    expect(storage.remove).toHaveBeenCalledWith([expect.stringMatching(/\/s3-[0-9a-f]{8}\.mp3$/)]);
  });

  it("marks failed scenes and stops early on a fatal ElevenLabs error", async () => {
    textToSpeechWithTimestamps.mockRejectedValue(new ElevenLabsError("quota_exceeded", "no credits"));
    const res = await generateLessonNarration(LESSON);
    expect(res).toMatchObject({ ok: false, reason: "unavailable", detail: "quota_exceeded" });
    expect(db.every((r) => r.status === "failed")).toBe(true);
    expect(db[0].error).toContain("quota_exceeded");
    // 3 lanes start at once, so at most 3 calls; none after the fatal error is known.
    expect(textToSpeechWithTimestamps.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("reports partial failures as ok with a count", async () => {
    textToSpeechWithTimestamps.mockImplementationOnce(async () => {
      throw new ElevenLabsError("unavailable", "busy");
    });
    const res = await generateLessonNarration(LESSON);
    expect(res).toMatchObject({ ok: true, generated: 2, failed: 1 });
  });

  it.each([
    ["no session", () => studioSession.mockResolvedValue(null), "unauthenticated"],
    ["unknown lesson", () => getStudioLesson.mockResolvedValue(null), "not_found"],
    ["not the owner", () => getStudioProject.mockResolvedValue(null), "not_found"],
    ["no ElevenLabs key", () => (config.ELEVENLABS_API_KEY = ""), "not_configured"],
  ])("refuses with %s", async (_name, arrange, reason) => {
    arrange();
    expect(await generateLessonNarration(LESSON)).toMatchObject({ ok: false, reason });
    expect(textToSpeechWithTimestamps).not.toHaveBeenCalled();
  });

  it("requires a storyboard and a voice", async () => {
    lesson.storyboard = null;
    expect(await generateLessonNarration(LESSON)).toEqual({ ok: false, reason: "invalid", detail: "no_storyboard" });
    lesson.storyboard = { title: "x", scenes: [scene("a", "x"), scene("b", "y")] };
    project.settings = readSettings({});
    expect(await generateLessonNarration(LESSON)).toEqual({ ok: false, reason: "invalid", detail: "no_voice" });
  });

  it("falls back to the server default voice", async () => {
    project.settings = readSettings({});
    config.ELEVENLABS_DEFAULT_VOICE_ID = "defaultVoice";
    const res = await generateLessonNarration(LESSON);
    expect(res.ok).toBe(true);
    expect(textToSpeechWithTimestamps.mock.calls[0][0].voiceId).toBe("defaultVoice");
  });

  it("rejects a non-uuid lesson id", async () => {
    expect(await generateLessonNarration("nope")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("listLessonNarration", () => {
  it("returns rows in scene order with signed URLs and a summary", async () => {
    await generateLessonNarration(LESSON);
    db.reverse();
    const res = await listLessonNarration(LESSON);
    expect(res.ok).toBe(true);
    expect(res.media.map((m) => m.sceneId)).toEqual(["s1", "s2", "s3"]);
    expect(res.media[0].url).toMatch(/^https:\/\/signed\//);
    expect(res.media[0].upToDate).toBe(true);
    expect(res.summary).toMatchObject({ total: 3, ready: 3, outdated: 0 });
    expect(res.scenes).toHaveLength(3);
  });
});

describe("getVoiceOverview", () => {
  it("summarizes narration per lesson and reports configuration", async () => {
    await generateLessonNarration(LESSON);
    config.ELEVENLABS_API_KEY = "";
    const res = await getVoiceOverview(PROJECT);
    expect(res).toMatchObject({ ok: true, configured: false, language: "ar" });
    expect(res.lessons[0]).toMatchObject({ hasStoryboard: true, summary: { total: 3, ready: 3 } });
  });
});

describe("saveVoiceSettings", () => {
  it("validates and merges into project settings", async () => {
    project.settings = readSettings({ voice: { voiceId: "voiceA" }, brand: { primaryColor: "#123456" } });
    updateStudioProject.mockImplementation(async (_id, patch) => ({
      ok: true,
      project: { ...project, settings: readSettings(patch.settings) },
    }));
    const res = await saveVoiceSettings(PROJECT, {
      voiceId: "voiceB",
      voiceName: "Layla",
      modelId: "eleven_flash_v2_5",
      stability: 0.4,
      similarityBoost: 0.8,
      style: 0.1,
      speed: 0.9,
    });
    expect(res).toMatchObject({ ok: true, voice: { voiceId: "voiceB", modelId: "eleven_flash_v2_5", speed: 0.9 } });
    const patch = updateStudioProject.mock.calls[0][1];
    expect(patch.settings.brand.primaryColor).toBe("#123456"); // other settings preserved
  });

  it.each([
    [{ voiceId: "" }],
    [{ voiceId: "a/b" }],
    [{ voiceId: "ok", modelId: "gpt-4" }],
    [{ voiceId: "ok", speed: 2 }],
  ])("rejects %j", async (input) => {
    expect(await saveVoiceSettings(PROJECT, input)).toEqual({ ok: false, reason: "invalid" });
    expect(updateStudioProject).not.toHaveBeenCalled();
  });
});

describe("listVoiceLibrary", () => {
  it("is not_configured without a key", async () => {
    config.ELEVENLABS_API_KEY = "";
    expect(await listVoiceLibrary()).toEqual({ ok: false, reason: "not_configured" });
  });

  it("caches the library", async () => {
    listVoices.mockResolvedValue([{ voiceId: "b", name: "B" }, { voiceId: "a", name: "A" }]);
    const first = await listVoiceLibrary();
    await listVoiceLibrary();
    expect(first.voices.map((v) => v.name)).toEqual(["A", "B"]);
    expect(listVoices).toHaveBeenCalledTimes(1);
    await listVoiceLibrary({ refresh: true });
    expect(listVoices).toHaveBeenCalledTimes(2);
  });

  it("maps an invalid key", async () => {
    listVoices.mockRejectedValue(new ElevenLabsError("unauthorized", "bad key"));
    expect(await listVoiceLibrary()).toEqual({ ok: false, reason: "not_configured", detail: "unauthorized" });
  });
});

describe("previewVoice", () => {
  it("streams a sample in the course language", async () => {
    textToSpeechStream.mockResolvedValue({ body: "stream", contentType: "audio/mpeg" });
    const res = await previewVoice({ projectId: PROJECT, voiceId: "voiceA", speed: 1.1 });
    expect(res).toEqual({ ok: true, body: "stream", contentType: "audio/mpeg" });
    expect(textToSpeechStream.mock.calls[0][0]).toMatchObject({
      text: sampleSentence("ar", "Intro to SQL"),
      languageCode: "ar",
      voiceSettings: { speed: 1.1 },
    });
  });

  it("checks ownership and input", async () => {
    expect(await previewVoice({ projectId: PROJECT })).toEqual({ ok: false, reason: "invalid" });
    getStudioProject.mockResolvedValue(null);
    expect(await previewVoice({ projectId: PROJECT, voiceId: "v" })).toEqual({ ok: false, reason: "not_found" });
  });

  it("rate-limits per user", () => {
    const now = 1_000_000;
    for (let i = 0; i < 8; i++) expect(takePreviewSlot("u-limit", now + i)).toBe(true);
    expect(takePreviewSlot("u-limit", now + 10)).toBe(false);
    expect(takePreviewSlot("u-limit", now + 61_000)).toBe(true);
  });
});

describe("sampleSentence", () => {
  it("speaks the course language", () => {
    expect(sampleSentence("en", "SQL")).toContain('"SQL"');
    expect(sampleSentence("ar", "")).toMatch(/[؀-ۿ]/);
  });
});

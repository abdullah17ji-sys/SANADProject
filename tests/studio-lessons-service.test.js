import { beforeEach, describe, expect, it, vi } from "vitest";

// Supabase-backed repository and the Mastra call are mocked: no network, no database.
vi.mock("@/repositories/studio-repository", async () => {
  const actual = await vi.importActual("@/repositories/studio-repository");
  return {
    syllabusEntry: actual.syllabusEntry,
    studioSession: vi.fn(),
    getStudioLesson: vi.fn(),
    getStudioProject: vi.fn(),
    updateStudioLesson: vi.fn(),
    updateStudioProject: vi.fn(),
  };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/studio/config", () => ({ hasOpenRouter: vi.fn(() => true) }));
vi.mock("@/mastra/studio/generate-structured", () => {
  class StudioAIError extends Error {
    constructor(kind, detail = kind) {
      super(detail);
      this.kind = kind;
    }
  }
  return { StudioAIError, generateStructured: vi.fn() };
});

import {
  getStudioLesson,
  getStudioProject,
  studioSession,
  updateStudioLesson,
  updateStudioProject,
} from "@/repositories/studio-repository";
import { hasOpenRouter } from "@/lib/studio/config";
import { generateStructured, StudioAIError } from "@/mastra/studio/generate-structured";
import { generateLessonContent, LESSON_TIMEOUT_MS, saveLessonContent } from "@/lib/studio/lessons/service";

const LESSON_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";

const syllabus = {
  modules: [
    {
      id: "m1",
      title: "Foundations",
      summary: "",
      lessons: [
        { id: "m1-l1", title: "What is SQL", summary: "", objectives: ["Explain SQL"], durationMinutes: 10, kind: "lecture" },
        { id: "m1-l2", title: "SELECT", summary: "Query rows", objectives: [], durationMinutes: 12, kind: "demo" },
      ],
    },
  ],
  finalProject: "",
};

const project = (extra = {}) => ({
  id: PROJECT_ID,
  title: "SQL",
  idea: "Teach SQL",
  language: "ar",
  level: "beginner",
  audience: "",
  brief: null,
  syllabus,
  stage: "syllabus",
  ...extra,
});

const lesson = (extra = {}) => ({
  id: LESSON_ID,
  projectId: PROJECT_ID,
  moduleKey: "m1",
  lessonKey: "m1-l2",
  position: 1,
  title: "SELECT",
  content: null,
  contentStatus: "empty",
  error: null,
  updatedAt: "2026-11-18T10:00:00Z",
  ...extra,
});

const content = {
  markdown: "## مقدمة\n\n\n\nنص الدرس",
  keyPoints: ["نقطة"],
  examples: [],
  glossary: [],
  summary: "ملخص",
  activity: "",
  readingMinutes: 99,
};

beforeEach(() => {
  vi.mocked(studioSession).mockResolvedValue({ user: { id: "u1" }, supabase: {} });
  vi.mocked(getStudioLesson).mockResolvedValue(lesson());
  vi.mocked(getStudioProject).mockResolvedValue(project());
  vi.mocked(hasOpenRouter).mockReturnValue(true);
  vi.mocked(updateStudioLesson).mockImplementation(async (id, patch) => ({
    ok: true,
    lesson: { ...lesson(), ...patch },
  }));
  vi.mocked(updateStudioProject).mockResolvedValue({ ok: true });
  vi.mocked(generateStructured).mockResolvedValue({ data: content, model: "openai/gpt-oss-120b" });
});

describe("generateLessonContent", () => {
  it("writes the lesson with the writer model and marks it ready", async () => {
    const result = await generateLessonContent(LESSON_ID);
    expect(result.ok).toBe(true);

    const call = vi.mocked(generateStructured).mock.calls[0][0];
    expect(call.role).toBe("writer");
    expect(call.timeoutMs).toBe(LESSON_TIMEOUT_MS);
    expect(call.instructions).toContain("COURSE LANGUAGE: Arabic");
    expect(call.instructions).toContain("guided demo");
    expect(call.prompt).toContain("What is SQL"); // previous lesson for continuity
    expect(call.prompt).toContain("none — this is the last lesson");

    const updates = vi.mocked(updateStudioLesson).mock.calls.map(([, patch]) => patch);
    expect(updates[0]).toEqual({ contentStatus: "generating", error: null });
    expect(updates[1].contentStatus).toBe("ready");
    expect(updates[1].content.markdown).toBe("## مقدمة\n\nنص الدرس");
    expect(updates[1].content.readingMinutes).toBe(1); // computed, not the model's guess
    expect(updateStudioProject).toHaveBeenCalledWith(PROJECT_ID, { stage: "content" });
  });

  it("does not move a project backwards", async () => {
    vi.mocked(getStudioProject).mockResolvedValue(project({ stage: "media" }));
    await generateLessonContent(LESSON_ID);
    expect(updateStudioProject).not.toHaveBeenCalled();
  });

  it("marks the lesson failed when the model fails", async () => {
    vi.mocked(generateStructured).mockRejectedValue(new StudioAIError("timeout", "aborted"));
    const result = await generateLessonContent(LESSON_ID);
    expect(result).toEqual({ ok: false, reason: "timeout" });
    const last = vi.mocked(updateStudioLesson).mock.calls.at(-1)[1];
    expect(last.contentStatus).toBe("failed");
    expect(last.error).toMatch(/^timeout: /);
  });

  it("keeps existing content ready when a rewrite fails", async () => {
    const existing = { ...content, markdown: "old", readingMinutes: 3 };
    vi.mocked(getStudioLesson).mockResolvedValue(lesson({ content: existing, contentStatus: "ready" }));
    vi.mocked(generateStructured).mockRejectedValue(new StudioAIError("unavailable"));
    const result = await generateLessonContent(LESSON_ID, { instruction: "simpler" });
    expect(result.reason).toBe("unavailable");
    const last = vi.mocked(updateStudioLesson).mock.calls.at(-1)[1];
    expect(last.contentStatus).toBe("ready");
    expect(last).not.toHaveProperty("content");
  });

  it("sends the current version and the instruction on a rewrite", async () => {
    const existing = { ...content, markdown: "old body text", readingMinutes: 3 };
    vi.mocked(getStudioLesson).mockResolvedValue(lesson({ content: existing, contentStatus: "ready" }));
    await generateLessonContent(LESSON_ID, { instruction: "  add an example about shops " });
    const call = vi.mocked(generateStructured).mock.calls[0][0];
    expect(call.instructions).toContain("REWRITE MODE");
    expect(call.prompt).toContain("old body text");
    expect(call.prompt).toContain("INSTRUCTOR'S REQUEST (highest priority): add an example about shops");
  });

  it("maps unexpected errors to unknown", async () => {
    vi.mocked(generateStructured).mockRejectedValue(new Error("boom"));
    expect(await generateLessonContent(LESSON_ID)).toEqual({ ok: false, reason: "unknown" });
  });

  it("returns not_configured without touching the lesson when there is no key", async () => {
    vi.mocked(hasOpenRouter).mockReturnValue(false);
    expect(await generateLessonContent(LESSON_ID)).toEqual({ ok: false, reason: "not_configured" });
    expect(updateStudioLesson).not.toHaveBeenCalled();
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("rejects bad input and missing access", async () => {
    expect(await generateLessonContent("nope")).toEqual({ ok: false, reason: "invalid" });
    expect(await generateLessonContent(LESSON_ID, { instruction: "x".repeat(1001) })).toEqual({
      ok: false,
      reason: "invalid",
    });

    vi.mocked(studioSession).mockResolvedValueOnce(null);
    expect(await generateLessonContent(LESSON_ID)).toEqual({ ok: false, reason: "unauthenticated" });

    vi.mocked(getStudioLesson).mockResolvedValueOnce(null);
    expect(await generateLessonContent(LESSON_ID)).toEqual({ ok: false, reason: "not_found" });

    // Lesson visible but the project is someone else's (instructor filter).
    vi.mocked(getStudioProject).mockResolvedValueOnce(null);
    expect(await generateLessonContent(LESSON_ID)).toEqual({ ok: false, reason: "not_found" });
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("requires the lesson to be in the syllabus", async () => {
    vi.mocked(getStudioProject).mockResolvedValue(project({ syllabus: null }));
    expect(await generateLessonContent(LESSON_ID)).toEqual({ ok: false, reason: "invalid" });
    expect(generateStructured).not.toHaveBeenCalled();
  });
});

describe("saveLessonContent", () => {
  it("validates and saves edited content", async () => {
    const edited = { ...content, markdown: "a\r\nb", readingMinutes: 7 };
    const result = await saveLessonContent(LESSON_ID, edited);
    expect(result.ok).toBe(true);
    const [, patch] = vi.mocked(updateStudioLesson).mock.calls[0];
    expect(patch).toMatchObject({ contentStatus: "ready", error: null });
    expect(patch.content.markdown).toBe("a\nb");
    expect(patch.content.readingMinutes).toBe(7);
  });

  it("rejects content that does not fit the schema", async () => {
    const result = await saveLessonContent(LESSON_ID, { ...content, keyPoints: [] });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("invalid");
    expect(result.issues[0].path).toBe("keyPoints");
    expect(updateStudioLesson).not.toHaveBeenCalled();
  });

  it("checks access", async () => {
    vi.mocked(getStudioProject).mockResolvedValueOnce(null);
    expect(await saveLessonContent(LESSON_ID, content)).toEqual({ ok: false, reason: "not_found" });
    expect(updateStudioLesson).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";
import {
  countByStatus,
  displayStatus,
  errorReason,
  estimateReadingMinutes,
  groupLessonsByModule,
  needsContent,
  STALE_GENERATING_MS,
  toListLesson,
} from "@/lib/studio/lessons/status";
import { contentToDraft, draftToContent, emptyDraft, sameDraft } from "@/lib/studio/lessons/draft";
import {
  InstructionSchema,
  lessonInstructions,
  lessonNeighbours,
  lessonPrompt,
  targetWords,
} from "@/lib/studio/lessons/prompt";

const NOW = Date.parse("2026-11-18T12:00:00Z");
const ago = (ms) => new Date(NOW - ms).toISOString();

const syllabus = {
  modules: [
    {
      id: "m1",
      title: "Basics",
      summary: "Start here",
      lessons: [
        { id: "m1-l1", title: "Intro", summary: "What it is", objectives: ["Define X"], durationMinutes: 8, kind: "lecture" },
        { id: "m1-l2", title: "Setup", summary: "Install", objectives: [], durationMinutes: 12, kind: "demo" },
      ],
    },
    {
      id: "m2",
      title: "Practice",
      summary: "",
      lessons: [{ id: "m2-l1", title: "Drills", summary: "Exercises", objectives: [], durationMinutes: 20, kind: "practice" }],
    },
  ],
  finalProject: "",
};

const row = (lessonKey, moduleKey, position, extra = {}) => ({
  id: `id-${lessonKey}`,
  lessonKey,
  moduleKey,
  position,
  title: lessonKey,
  contentStatus: "empty",
  updatedAt: ago(1000),
  ...extra,
});

describe("status helpers", () => {
  it("treats an old 'generating' as failed and a recent one as generating", () => {
    expect(displayStatus(row("a", "m1", 0, { contentStatus: "generating" }), NOW)).toBe("generating");
    const stale = row("a", "m1", 0, { contentStatus: "generating", updatedAt: ago(STALE_GENERATING_MS + 1) });
    expect(displayStatus(stale, NOW)).toBe("failed");
    expect(needsContent(stale, NOW)).toBe(true);
  });

  it("knows which lessons are missing content", () => {
    expect(needsContent(row("a", "m1", 0), NOW)).toBe(true);
    expect(needsContent(row("a", "m1", 0, { contentStatus: "failed" }), NOW)).toBe(true);
    expect(needsContent(row("a", "m1", 0, { contentStatus: "ready", hasContent: true }), NOW)).toBe(false);
    expect(needsContent(row("a", "m1", 0, { contentStatus: "ready", content: null }), NOW)).toBe(true);
    expect(needsContent(row("a", "m1", 0, { contentStatus: "generating" }), NOW)).toBe(false);
  });

  it("counts statuses", () => {
    const lessons = [
      row("a", "m1", 0, { contentStatus: "ready" }),
      row("b", "m1", 1, { contentStatus: "failed" }),
      row("c", "m2", 2),
    ];
    expect(countByStatus(lessons, NOW)).toEqual({ empty: 1, generating: 0, ready: 1, failed: 1, total: 3 });
  });

  it("groups lessons by syllabus module in order, orphans last", () => {
    const groups = groupLessonsByModule(syllabus, [
      row("m2-l1", "m2", 2),
      row("m1-l2", "m1", 1),
      row("m1-l1", "m1", 0),
      row("gone", "m9", 3),
    ]);
    expect(groups.map((g) => g.module?.id ?? null)).toEqual(["m1", "m2", null]);
    expect(groups[0].lessons.map((l) => [l.row.lessonKey, l.number, l.entry?.kind])).toEqual([
      ["m1-l1", 1, "lecture"],
      ["m1-l2", 2, "demo"],
    ]);
    expect(groups[2].lessons[0]).toMatchObject({ entry: null, number: 4 });
  });

  it("maps stored errors to reasons", () => {
    expect(errorReason("timeout: took too long")).toBe("timeout");
    expect(errorReason("weird")).toBe("unknown");
    expect(errorReason(null)).toBe("interrupted");
  });

  it("slims a full lesson for the list", () => {
    const slim = toListLesson({
      ...row("a", "m1", 0),
      content: { markdown: "x", readingMinutes: 4 },
      quiz: { big: true },
      error: null,
    });
    expect(slim).toMatchObject({ hasContent: true, readingMinutes: 4 });
    expect(slim).not.toHaveProperty("content");
    expect(slim).not.toHaveProperty("quiz");
  });

  it("estimates reading time per language", () => {
    const words = Array.from({ length: 600 }, () => "word").join(" ");
    expect(estimateReadingMinutes({ markdown: words }, "en")).toBe(3);
    expect(estimateReadingMinutes({ markdown: words }, "ar")).toBe(4);
    expect(estimateReadingMinutes({ markdown: "" }, "en")).toBe(1);
  });
});

describe("draft", () => {
  const content = {
    markdown: "## Hi\n\nBody",
    keyPoints: ["One"],
    examples: [{ title: "Ex", body: "Body" }],
    glossary: [{ term: "T", definition: "D" }],
    summary: "Sum",
    activity: "Do it",
    readingMinutes: 5,
  };

  it("round-trips content", () => {
    const result = draftToContent(contentToDraft(content), "en");
    expect(result).toEqual({ ok: true, content });
  });

  it("drops blank rows and estimates the reading time when empty", () => {
    const draft = {
      ...contentToDraft(content),
      keyPoints: ["  One ", "", "  "],
      glossary: [{ term: "", definition: "" }, { term: "T", definition: "D" }],
      examples: [{ title: " ", body: "" }],
      readingMinutes: "",
    };
    const result = draftToContent(draft, "en");
    expect(result.ok).toBe(true);
    expect(result.content.keyPoints).toEqual(["One"]);
    expect(result.content.glossary).toHaveLength(1);
    expect(result.content.examples).toEqual([]);
    expect(result.content.readingMinutes).toBe(1);
  });

  it("reports invalid fields", () => {
    const result = draftToContent(
      { ...emptyDraft(), glossary: [{ term: "Only term", definition: "" }], readingMinutes: "999" },
      "en",
    );
    expect(result.ok).toBe(false);
    expect(result.fields).toEqual(expect.arrayContaining(["markdown", "keyPoints", "summary", "glossary", "readingMinutes"]));
  });

  it("opens partial or missing content", () => {
    expect(contentToDraft(null)).toEqual(emptyDraft());
    expect(contentToDraft({ markdown: "x", keyPoints: "nope" }).keyPoints).toEqual([""]);
    expect(sameDraft(contentToDraft(content), contentToDraft(content))).toBe(true);
  });
});

describe("prompt", () => {
  it("finds neighbours across modules", () => {
    const n = lessonNeighbours(syllabus, "m1-l2");
    expect(n.index).toBe(1);
    expect(n.total).toBe(3);
    expect(n.previous.title).toBe("Intro");
    expect(n.next).toMatchObject({ title: "Drills", moduleTitle: "Practice" });
    expect(lessonNeighbours(syllabus, "m1-l1").previous).toBeNull();
    expect(lessonNeighbours(syllabus, "m2-l1").next).toBeNull();
  });

  it("sizes the lesson from its duration", () => {
    expect(targetWords(1)).toBe(700);
    expect(targetWords(10)).toBe(1100);
    expect(targetWords(200)).toBe(3500);
  });

  it("states language, level and lesson kind in the instructions", () => {
    const ar = lessonInstructions({ language: "ar", level: "advanced", kind: "demo", minutes: 10, rewrite: false });
    expect(ar).toContain("COURSE LANGUAGE: Arabic");
    expect(ar).toContain("Modern Standard Arabic");
    expect(ar).toContain("advanced");
    expect(ar).toContain("guided demo");
    expect(ar).not.toContain("REWRITE MODE");
    const en = lessonInstructions({ language: "en", level: "beginner", kind: "lecture", minutes: 10, rewrite: true });
    expect(en).toContain("COURSE LANGUAGE: English");
    expect(en).toContain("REWRITE MODE");
  });

  it("puts the course, module, lesson, neighbours and request in the prompt", () => {
    const project = {
      title: "",
      idea: "Teach SQL",
      language: "en",
      level: "beginner",
      audience: "analysts",
      brief: { title: "SQL for Analysts", description: "Learn SQL", audience: "Data analysts", level: "beginner", outcomes: ["Write queries", "Join tables"] },
    };
    const prompt = lessonPrompt({
      project,
      module: syllabus.modules[0],
      entry: syllabus.modules[0].lessons[1],
      neighbours: lessonNeighbours(syllabus, "m1-l2"),
      instruction: "Add an example about invoices",
      current: { markdown: "old body", keyPoints: ["k"], examples: [], glossary: [], summary: "s", activity: "" },
    });
    expect(prompt).toContain("SQL for Analysts");
    expect(prompt).toContain("MODULE: Basics");
    expect(prompt).toContain('"title": "Setup"');
    expect(prompt).toContain("lesson 2 of 3");
    expect(prompt).toContain("PREVIOUS LESSON");
    expect(prompt).toContain("Intro");
    expect(prompt).toContain("Drills");
    expect(prompt).toContain("old body");
    expect(prompt).toContain("INSTRUCTOR'S REQUEST (highest priority): Add an example about invoices");
  });

  it("falls back to the project idea without a brief", () => {
    const prompt = lessonPrompt({
      project: { title: "", idea: "Teach Arabic calligraphy", language: "ar", level: "beginner", audience: "", brief: null },
      module: syllabus.modules[0],
      entry: syllabus.modules[0].lessons[0],
      neighbours: lessonNeighbours(syllabus, "m1-l1"),
    });
    expect(prompt).toContain("Teach Arabic calligraphy");
    expect(prompt).toContain("none — this is the first lesson");
    expect(prompt).not.toContain("INSTRUCTOR'S REQUEST");
  });

  it("limits instructions", () => {
    expect(InstructionSchema.safeParse("x".repeat(1001)).success).toBe(false);
    expect(InstructionSchema.parse("  simpler  ")).toBe("simpler");
  });
});

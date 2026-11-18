import { describe, expect, it } from "vitest";
import {
  clip,
  computeReadiness,
  courseFieldsFromBrief,
  coursePath,
  finalExamTitle,
  orderedLessons,
  quizDuration,
  quizQuestionRows,
  readMapping,
  stableHash,
  videoExtension,
} from "@/lib/studio/publish/logic";
import { isPathInCourse } from "@/lib/courses/validation";
import { questionSchema } from "@/lib/quizzes/validation";

const COURSE = "11111111-1111-4111-8111-111111111111";

const brief = {
  title: "Intro",
  subtitle: "Sub",
  description: "Desc.",
  audience: "All",
  level: "beginner",
  outcomes: ["One", "Two"],
  estimatedHours: 2,
  category: "",
  tags: ["Data"],
};
const syllabus = {
  modules: [
    { id: "m1", title: "A", lessons: [{ id: "l1", title: "L1", durationMinutes: 5 }, { id: "l2", title: "L2", durationMinutes: 5 }] },
    { id: "m2", title: "B", lessons: [{ id: "l3", title: "L3", durationMinutes: 5 }] },
  ],
};
const quiz = {
  title: "Q",
  questions: [{ id: "q1", type: "mcq", prompt: "P", options: ["a", "b"], answerIndex: 1, explanation: "e" }],
};
const content = { markdown: "x", keyPoints: ["k"], summary: "s", readingMinutes: 1 };

describe("courseFieldsFromBrief", () => {
  it("builds title, description with outcomes, and falls back to the first tag as category", () => {
    expect(courseFieldsFromBrief({ title: "", idea: "" }, brief)).toEqual({
      title: "Intro",
      description: "Sub\n\nDesc.\n\n• One\n• Two",
      category: "Data",
    });
  });

  it("respects SANAD's course limits", () => {
    const long = { ...brief, title: "T ".repeat(100), description: "Sentence one. ".repeat(250), category: "C".repeat(80) };
    const fields = courseFieldsFromBrief({}, long);
    expect(fields.title.length).toBeLessThanOrEqual(120);
    expect(fields.description.length).toBeLessThanOrEqual(2000);
    expect(fields.category.length).toBeLessThanOrEqual(60);
  });
});

describe("quizQuestionRows", () => {
  it("produces rows the instructor quiz editor accepts", () => {
    const { rows, skipped } = quizQuestionRows({
      title: "Q",
      questions: [
        { id: "a", type: "mcq", prompt: "Which?", options: ["x", "y", "z"], answerIndex: 2, explanation: "e", difficulty: "hard" },
        { id: "b", type: "true_false", prompt: "صح؟", options: ["صح", "خطأ"], answerIndex: 1, explanation: "e" },
      ],
    });
    expect(skipped).toBe(0);
    for (const row of rows) {
      const parsed = questionSchema.safeParse({
        type: row.type,
        difficulty: row.difficulty,
        text: row.question_text,
        options: row.options,
        answer: row.correct_answer,
      });
      expect(parsed.success).toBe(true);
    }
    expect(rows.map((r) => [r.correct_answer, r.order, r.difficulty])).toEqual([
      ["z", 0, "hard"],
      ["خطأ", 1, "medium"],
    ]);
  });

  it("skips questions with duplicate options or too many options", () => {
    const { rows, skipped } = quizQuestionRows({
      title: "Q",
      questions: [
        { id: "a", type: "mcq", prompt: "P", options: ["same", "same"], answerIndex: 0, explanation: "e" },
        { id: "b", type: "mcq", prompt: "P", options: ["1", "2"], answerIndex: 0, explanation: "e" },
      ],
    });
    expect(skipped).toBe(1);
    expect(rows).toHaveLength(1);
    expect(rows[0].order).toBe(0);
  });

  it("clips long options to the editor's 300 characters", () => {
    const { rows } = quizQuestionRows({
      title: "Q",
      questions: [{ id: "a", type: "mcq", prompt: "P", options: ["x ".repeat(190), "y"], answerIndex: 0, explanation: "e" }],
    });
    expect(rows[0].options[0].length).toBeLessThanOrEqual(300);
    expect(rows[0].correct_answer).toBe(rows[0].options[0]);
  });
});

describe("helpers", () => {
  it("clip cuts at a word boundary", () => {
    expect(clip("one two three four five six", 20)).toBe("one two three four…");
    expect(clip("x".repeat(30), 10)).toBe("xxxxxxxxx…");
    expect(clip("  short  ", 12)).toBe("short");
  });

  it("stableHash ignores key order", () => {
    expect(stableHash({ a: 1, b: [1, { c: 2, d: 3 }] })).toBe(stableHash({ b: [1, { d: 3, c: 2 }], a: 1 }));
    expect(stableHash({ a: 1 })).not.toBe(stableHash({ a: 2 }));
  });

  it("coursePath passes the course upload path check", () => {
    expect(isPathInCourse(coursePath(COURSE, "0e9b8a52-1f7a-4c5e-9d1c-2b3a4c5d6e7f", "pptx"), COURSE)).toBe(true);
  });

  it("videoExtension and quizDuration", () => {
    expect(videoExtension({ storagePath: "p/v.webm" })).toBe("webm");
    expect(videoExtension({ storagePath: "p/v", mimeType: "video/mp4" })).toBe("mp4");
    expect(quizDuration(1)).toBe(5);
    expect(quizDuration(20)).toBe(30);
    expect(quizDuration(1000)).toBe(600);
  });

  it("finalExamTitle avoids repeating the label", () => {
    expect(finalExamTitle({ title: "Final exam: SQL" }, "SQL", "en")).toBe("Final exam: SQL");
    expect(finalExamTitle({ title: "SQL review" }, "SQL", "ar")).toBe("الاختبار النهائي: SQL review");
  });

  it("readMapping ignores mappings of another course or bad shapes", () => {
    const good = { version: 1, courseId: COURSE, lessons: { l1: { quizId: COURSE } }, finalExam: {} };
    expect(readMapping(good, COURSE).lessons.l1.quizId).toBe(COURSE);
    expect(readMapping(good, "22222222-2222-4222-8222-222222222222").lessons).toEqual({});
    expect(readMapping({ junk: true }, COURSE).lessons).toEqual({});
    expect(readMapping(null, COURSE).courseId).toBe(COURSE);
  });

  it("orderedLessons follows the syllabus and numbers lessons per module", () => {
    const rows = ["l3", "l1", "l2", "orphan"].map((k) => ({ id: k, lessonKey: k }));
    expect(orderedLessons(syllabus, rows).map((l) => [l.row.id, l.number])).toEqual([
      ["l1", "1.1"],
      ["l2", "1.2"],
      ["l3", "2.1"],
    ]);
  });
});

describe("computeReadiness", () => {
  const lessons = [
    { id: "r1", lessonKey: "l1", content, quiz },
    { id: "r2", lessonKey: "l2", content: null, quiz: null },
    { id: "r3", lessonKey: "l3", content, quiz: null },
  ];

  it("counts what is ready and allows publishing", () => {
    const r = computeReadiness({
      project: { brief, syllabus, finalExam: quiz },
      lessons,
      videoLessonIds: ["r1"],
      academies: [{ id: "a" }],
    });
    expect(r.items).toEqual({
      brief: { done: true },
      syllabus: { done: true, lessonCount: 3 },
      lessons: { done: 2, total: 3 },
      quizzes: { done: 1, total: 3 },
      videos: { done: 1, total: 3 },
      finalExam: { done: true },
    });
    expect(r).toMatchObject({ canPublish: true, blocking: [], academy: { ok: true, count: 1 } });
  });

  it("lists what blocks publishing", () => {
    const r = computeReadiness({ project: { brief: null, syllabus: null }, lessons: [], videoLessonIds: [], academies: [] });
    expect(r.blocking).toEqual(["brief", "syllabus", "academy"]);
    expect(r.canPublish).toBe(false);

    const empty = computeReadiness({
      project: { brief, syllabus },
      lessons: lessons.map((l) => ({ ...l, content: null })),
      videoLessonIds: [],
      academies: [{ id: "a" }],
    });
    expect(empty.blocking).toEqual(["content"]);
  });
});

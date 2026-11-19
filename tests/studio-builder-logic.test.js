import { describe, expect, it } from "vitest";
import {
  StartSchema,
  appendLesson,
  guessLanguage,
  lessonProgress,
  removeLessonFromSyllabus,
  startFromForm,
  syllabusLessons,
} from "@/lib/studio/builder/logic";
import { SyllabusSchema } from "@/lib/studio/schemas";

const form = (entries) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

describe("start form", () => {
  it("reads an existing-course start", () => {
    const id = "2b0f3c43-7a3e-4a43-9a52-4a5f3f2a1c11";
    const values = startFromForm(form({ source: "existing", courseId: id, language: "en", level: "advanced" }));
    expect(StartSchema.parse(values)).toEqual({ source: "existing", courseId: id, language: "en", level: "advanced" });
  });

  it("reads a quick new course and requires a title", () => {
    const values = startFromForm(form({ source: "new", title: "  Excel  ", language: "ar" }));
    expect(StartSchema.parse(values)).toMatchObject({ source: "new", title: "Excel", level: "beginner" });
    expect(StartSchema.safeParse({ ...values, title: " " }).success).toBe(false);
  });

  it("guesses the course language from its text", () => {
    expect(guessLanguage("تحليل البيانات")).toBe("ar");
    expect(guessLanguage("Data analysis")).toBe("en");
    expect(guessLanguage("123", "en")).toBe("en");
  });
});

describe("appendLesson", () => {
  it("creates the first section from the course title", () => {
    const res = appendLesson(null, { title: "Intro", notes: "Why Excel" }, { courseTitle: "Excel" });
    expect(res.ok).toBe(true);
    expect(res.lessonKey).toBe("m1-l1");
    expect(res.syllabus.modules).toHaveLength(1);
    expect(res.syllabus.modules[0]).toMatchObject({ id: "m1", title: "Excel" });
    expect(res.syllabus.modules[0].lessons[0]).toMatchObject({ title: "Intro", summary: "Why Excel", kind: "lecture" });
    expect(SyllabusSchema.safeParse(res.syllabus).success).toBe(true);
  });

  it("appends to the last section, or opens a new one on request", () => {
    let s = appendLesson(null, { title: "A" }, { courseTitle: "C" }).syllabus;
    const second = appendLesson(s, { title: "B" });
    expect(second.lessonKey).toBe("m1-l2");
    s = second.syllabus;
    const third = appendLesson(s, { title: "C1", sectionTitle: "Part 2" });
    expect(third.moduleKey).toBe("m2");
    expect(third.lessonKey).toBe("m2-l1");
    expect(third.syllabus.modules[1].title).toBe("Part 2");
    expect(syllabusLessons(third.syllabus).map((l) => l.number)).toEqual(["1.1", "1.2", "2.1"]);
  });

  it("never reuses a key after a lesson was removed", () => {
    let s = appendLesson(null, { title: "A" }).syllabus;
    s = appendLesson(s, { title: "B" }).syllabus;
    s = removeLessonFromSyllabus(s, "m1-l1");
    const res = appendLesson(s, { title: "C" });
    expect(new Set(syllabusLessons(res.syllabus).map((l) => l.key)).size).toBe(2);
  });

  it("rejects a blank title", () => {
    expect(appendLesson(null, { title: "  " })).toMatchObject({ ok: false, reason: "invalid" });
  });
});

describe("removeLessonFromSyllabus", () => {
  it("drops empty sections and returns null when nothing is left", () => {
    let s = appendLesson(null, { title: "A" }).syllabus;
    s = appendLesson(s, { title: "B", sectionTitle: "Two" }).syllabus;
    const left = removeLessonFromSyllabus(s, "m2-l1");
    expect(left.modules).toHaveLength(1);
    expect(removeLessonFromSyllabus(left, "m1-l1")).toBeNull();
  });
});

describe("lessonProgress", () => {
  it("locks later steps until content exists", () => {
    const p = lessonProgress({ contentStatus: "empty", quizStatus: "empty", storyboardStatus: "empty" });
    expect(p.steps).toEqual({ content: "todo", quiz: "locked", video: "locked" });
    expect(p.next).toBe("content");
  });

  it("makes the video in one step: plan the scenes, then render the file", () => {
    const planning = lessonProgress({ contentStatus: "ready", quizStatus: "ready", storyboardStatus: "empty" });
    expect(planning).toMatchObject({ next: "video", videoPhase: "plan", scenesReady: false });
    expect(planning.steps.video).toBe("todo");
    expect(lessonProgress({ contentStatus: "ready", storyboardStatus: "generating" }).steps.video).toBe("working");

    const lesson = { contentStatus: "ready", quizStatus: "ready", storyboardStatus: "ready" };
    expect(lessonProgress(lesson)).toMatchObject({ next: "video", videoPhase: "render", scenesReady: true });
    expect(lessonProgress(lesson, { status: "rendering" }).steps.video).toBe("working");
    expect(lessonProgress(lesson, { status: "ready" })).toMatchObject({ next: null, done: 3 });
  });
});

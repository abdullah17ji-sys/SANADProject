import { describe, expect, it } from "vitest";
import {
  OVERVIEW_STAGES,
  computeStageStats,
  overallCompletion,
  projectFacts,
  renderedLessons,
} from "@/lib/studio/pipeline/overview";

const lesson = (id, extra = {}) => ({
  id,
  contentStatus: "empty",
  quizStatus: "empty",
  storyboardStatus: "empty",
  storyboard: null,
  ...extra,
});
const scenes = (...ids) => ({ scenes: ids.map((id) => ({ id })) });

describe("renderedLessons", () => {
  it("lists lessons with a ready video", () => {
    const media = [
      { lessonId: "a", kind: "video", sceneId: null, status: "failed" },
      { lessonId: "b", kind: "video", sceneId: null, status: "ready" },
    ];
    expect([...renderedLessons(media)]).toEqual(["b"]);
  });
});

describe("computeStageStats", () => {
  it("returns one card per stage, in pipeline order", () => {
    const stats = computeStageStats({ project: { idea: "x" } });
    expect(stats.map((s) => s.key)).toEqual(OVERVIEW_STAGES.map((s) => s.key));
    expect(stats.find((s) => s.key === "idea").state).toBe("done");
    expect(stats.find((s) => s.key === "content")).toMatchObject({ state: "todo", total: 0 });
  });

  it("counts lessons written, quizzes, storyboards and videos", () => {
    const lessons = [
      lesson("a", { contentStatus: "ready", quizStatus: "ready", storyboardStatus: "ready", storyboard: scenes("s1") }),
      lesson("b", { contentStatus: "ready", quizStatus: "failed" }),
      lesson("c", { contentStatus: "failed" }),
    ];
    const media = [{ lessonId: "a", kind: "video", sceneId: null, status: "ready" }];
    const project = {
      idea: "x",
      brief: {},
      syllabus: { modules: [{}, {}] },
      finalExam: null,
      stage: "content",
    };
    const byKey = Object.fromEntries(computeStageStats({ project, lessons, media }).map((s) => [s.key, s]));

    expect(byKey.syllabus).toMatchObject({ state: "done", done: 3, total: 3, extra: { modules: 2 } });
    expect(byKey.content).toMatchObject({ state: "partial", done: 2, total: 3, failed: 1 });
    expect(byKey.assessments).toMatchObject({ state: "partial", done: 1, failed: 1, extra: { finalExam: false } });
    expect(byKey.storyboard).toMatchObject({ state: "partial", done: 1 });
    expect(byKey.video).toMatchObject({ state: "partial", done: 1 });
    expect(byKey.publish.state).toBe("todo");
    expect(byKey.content.tab).toBe("lessons");
  });

  it("marks publish done once published", () => {
    const stats = computeStageStats({ project: { courseId: "c1" }, lessons: [lesson("a")] });
    expect(stats.find((s) => s.key === "publish").state).toBe("done");
  });

  it("needs every quiz AND the final exam for assessments to be done", () => {
    const lessons = [lesson("a", { quizStatus: "ready" })];
    const without = computeStageStats({ project: {}, lessons }).find((s) => s.key === "assessments");
    const withExam = computeStageStats({ project: { finalExam: {} }, lessons }).find((s) => s.key === "assessments");
    expect(without.state).toBe("partial");
    expect(withExam.state).toBe("done");
  });
});

describe("overallCompletion", () => {
  it("is 0 for nothing and 100 for everything", () => {
    expect(overallCompletion(computeStageStats({ project: {} }))).toBe(0);
    const done = {
      contentStatus: "ready",
      quizStatus: "ready",
      storyboardStatus: "ready",
      storyboard: scenes("s1"),
    };
    const stats = computeStageStats({
      project: { idea: "x", brief: {}, finalExam: {}, courseId: "c" },
      lessons: [lesson("a", done)],
      media: [{ lessonId: "a", kind: "video", status: "ready" }],
    });
    expect(overallCompletion(stats)).toBe(100);
  });
});

describe("projectFacts", () => {
  it("sums syllabus minutes and prefers brief values", () => {
    const facts = projectFacts(
      {
        language: "en",
        level: "beginner",
        audience: "devs",
        brief: { level: "advanced", audience: "senior devs", estimatedHours: 6 },
        syllabus: {
          modules: [
            { lessons: [{ durationMinutes: 20 }, { durationMinutes: 25 }] },
            { lessons: [{ durationMinutes: 30 }] },
          ],
        },
      },
      [],
    );
    expect(facts).toEqual({
      language: "en",
      level: "advanced",
      audience: "senior devs",
      modules: 2,
      lessons: 3,
      minutes: 75,
      estimatedHours: 6,
    });
  });

  it("copes with an empty project", () => {
    expect(projectFacts(null, [])).toMatchObject({ language: "ar", level: "beginner", lessons: 0, minutes: 0 });
  });
});

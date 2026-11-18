import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuizSchema } from "@/lib/studio/schemas";
import {
  blankQuestion,
  changeQuestionType,
  finalizeQuestions,
  hashString,
  isCatchAllOption,
  moveItem,
  nextQuestionId,
  quizStats,
  removeOption,
  scoreQuiz,
  shuffleQuestion,
  validateQuiz,
} from "@/lib/studio/assessments/quiz-utils";
import {
  finalExamDraftSchema,
  finalExamRequest,
  lessonQuizDraftSchema,
  lessonQuizRequest,
} from "@/lib/studio/assessments/generation";
import { groupByModule, toClientLesson } from "@/lib/studio/assessments/view-model";

// --- Mocks for the service (no Supabase, no OpenRouter) -------------------------------------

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
vi.mock("@/repositories/studio-repository", async () => {
  const actual = await vi.importActual("@/repositories/studio-repository");
  return {
    syllabusEntry: actual.syllabusEntry,
    studioSession: vi.fn(),
    getStudioLesson: vi.fn(),
    getStudioProject: vi.fn(),
    listStudioLessons: vi.fn(),
    updateStudioLesson: vi.fn(),
    updateStudioProject: vi.fn(),
  };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { hasOpenRouter } from "@/lib/studio/config";
import { StudioAIError, generateStructured } from "@/mastra/studio/generate-structured";
import {
  getStudioLesson,
  getStudioProject,
  listStudioLessons,
  studioSession,
  updateStudioLesson,
  updateStudioProject,
} from "@/repositories/studio-repository";
import {
  examModules,
  generateFinalExam,
  generateLessonQuiz,
  saveFinalExam,
  saveLessonQuiz,
} from "@/lib/studio/assessments/service";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const LESSON_ID = "22222222-2222-4222-8222-222222222222";

const mcq = (n, extra = {}) => ({
  type: "mcq",
  prompt: `Which statement about concept ${n} is correct?`,
  options: [`Right ${n}`, `Wrong A${n}`, `Wrong B${n}`, `Wrong C${n}`],
  answerIndex: 0,
  explanation: `Because ${n}.`,
  difficulty: ["easy", "medium", "hard"][n % 3],
  objectiveIndex: n % 2,
  ...extra,
});
const tf = (n, answer = true, extra = {}) => ({
  type: "true_false",
  prompt: `Statement number ${n} holds.`,
  answer,
  explanation: `It ${answer ? "does" : "does not"}.`,
  difficulty: "medium",
  objectiveIndex: n % 2,
  ...extra,
});
const lessonDraft = () => ({
  title: "Lesson quiz",
  questions: [mcq(1), mcq(2), mcq(3), mcq(4), tf(5, true), tf(6, false)],
});

// --- quiz-utils ------------------------------------------------------------------------------

describe("shuffleQuestion", () => {
  const q = { id: "q1", type: "mcq", options: ["A", "B", "C", "D"], answerIndex: 0 };

  it("is deterministic for the same seed and keeps the correct option", () => {
    const a = shuffleQuestion(q, "lesson:q1");
    const b = shuffleQuestion(q, "lesson:q1");
    expect(a).toEqual(b);
    expect(a.options.slice().sort()).toEqual(["A", "B", "C", "D"]);
    expect(a.options[a.answerIndex]).toBe("A");
  });

  it("spreads the correct answer over positions across questions", () => {
    const positions = new Set();
    for (let i = 0; i < 40; i++) positions.add(shuffleQuestion(q, `seed:${i}`).answerIndex);
    expect(positions.size).toBeGreaterThanOrEqual(3);
  });

  it("leaves true/false questions alone", () => {
    const t = { id: "q2", type: "true_false", options: ["True", "False"], answerIndex: 1 };
    expect(shuffleQuestion(t, "x")).toBe(t);
  });

  it("hashes strings stably", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("abc")).not.toBe(hashString("abd"));
  });
});

describe("finalizeQuestions", () => {
  it("assigns ids, localizes true/false, resolves objectives and validates with QuizSchema", () => {
    const questions = finalizeQuestions(lessonDraft().questions, {
      language: "ar",
      objectives: ["Objective A", "Objective B"],
      idPrefix: "q",
      seed: "lesson",
    });
    expect(questions.map((q) => q.id)).toEqual(["q1", "q2", "q3", "q4", "q5", "q6"]);
    expect(questions[4]).toMatchObject({ options: ["صح", "خطأ"], answerIndex: 0 });
    expect(questions[5]).toMatchObject({ options: ["صح", "خطأ"], answerIndex: 1 });
    expect(questions[0].objective).toBe("Objective B");
    for (const q of questions.filter((x) => x.type === "mcq")) {
      expect(q.options[q.answerIndex]).toMatch(/^Right/);
    }
    expect(QuizSchema.safeParse({ title: "t", questions }).success).toBe(true);
  });
});

describe("isCatchAllOption", () => {
  it.each(["All of the above", "none of these", "Both A and C", "كل ما سبق", "جميع ما سبق", "لا شيء مما سبق"])(
    "flags %s",
    (o) => expect(isCatchAllOption(o)).toBe(true),
  );
  it.each(["A cached result", "Above-average latency", "سبق تعريف المتغير", "Allows overriding"])("allows %s", (o) =>
    expect(isCatchAllOption(o)).toBe(false),
  );
});

describe("validateQuiz", () => {
  const good = {
    title: "Quiz",
    passingScore: 70,
    questions: [
      { id: "q1", type: "mcq", prompt: "P?", options: ["a", "b", "c"], answerIndex: 2, explanation: "E", difficulty: "easy" },
      { id: "q2", type: "true_false", prompt: "S.", options: ["True", "False"], answerIndex: 1, explanation: "E" },
    ],
  };

  it("accepts a valid quiz and fills defaults", () => {
    const r = validateQuiz(good);
    expect(r.ok).toBe(true);
    expect(r.quiz.questions[1].difficulty).toBe("medium");
  });

  it("reports per-question problems", () => {
    const r = validateQuiz({
      ...good,
      questions: [
        { ...good.questions[0], prompt: "", options: ["a", "A ", "c"] },
        { ...good.questions[1], id: "q1" },
      ],
    });
    expect(r.ok).toBe(false);
    expect(r.questionErrors[0]).toEqual(expect.arrayContaining(["field_prompt", "duplicate_options"]));
    expect(r.questionErrors[1]).toContain("duplicate_id");
  });

  it("reports quiz-level problems", () => {
    const r = validateQuiz({ ...good, title: "", passingScore: 120 });
    expect(r.quizErrors).toEqual(expect.arrayContaining(["field_title", "field_passingScore"]));
  });

  it("rejects an out-of-range answer", () => {
    const r = validateQuiz({ ...good, questions: [{ ...good.questions[0], answerIndex: 3 }] });
    expect(r.questionErrors[0]).toContain("field_answerIndex");
  });
});

describe("editor helpers", () => {
  it("removeOption keeps the correct answer pointing at the same option", () => {
    const q = { type: "mcq", options: ["a", "b", "c", "d"], answerIndex: 2 };
    expect(removeOption(q, 0)).toMatchObject({ options: ["b", "c", "d"], answerIndex: 1 });
    expect(removeOption(q, 2)).toMatchObject({ options: ["a", "b", "d"], answerIndex: 0 });
    expect(removeOption({ ...q, options: ["a", "b", "c"] }, 0).options).toHaveLength(3);
  });

  it("moveItem swaps neighbours and ignores out-of-range moves", () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });

  it("nextQuestionId avoids taken ids", () => {
    expect(nextQuestionId([{ id: "q1" }, { id: "q3" }])).toBe("q4");
    expect(nextQuestionId([{ id: "fe2" }, { id: "fe3" }], "fe")).toBe("fe4");
  });

  it("blankQuestion / changeQuestionType use course-language true/false labels", () => {
    expect(blankQuestion("true_false", { id: "q1", language: "ar" }).options).toEqual(["صح", "خطأ"]);
    const switched = changeQuestionType(blankQuestion("true_false", { id: "q1", language: "en" }), "mcq", "en");
    expect(switched.options).toHaveLength(4);
  });
});

describe("scoreQuiz / quizStats", () => {
  const quiz = {
    passingScore: 60,
    questions: [
      { id: "a", answerIndex: 0, type: "mcq", difficulty: "easy" },
      { id: "b", answerIndex: 1, type: "true_false", difficulty: "hard" },
      { id: "c", answerIndex: 2, type: "mcq", difficulty: "hard" },
    ],
  };
  it("scores answers and decides pass/fail", () => {
    const s = scoreQuiz(quiz, { a: 0, b: 1, c: 0 });
    expect(s).toMatchObject({ correct: 2, total: 3, percent: 67, passed: true });
    expect(s.results[2]).toEqual({ id: "c", chosen: 0, correct: false });
    expect(scoreQuiz(quiz, {}).passed).toBe(false);
  });
  it("counts types and difficulties", () => {
    expect(quizStats(quiz)).toEqual({
      total: 3,
      byType: { mcq: 2, true_false: 1 },
      byDifficulty: { easy: 1, medium: 0, hard: 2 },
    });
  });
});

// --- generation schemas & prompts -----------------------------------------------------------

describe("lessonQuizDraftSchema", () => {
  const schema = lessonQuizDraftSchema({ objectiveCount: 2 });

  it("accepts a good draft", () => {
    expect(schema.safeParse(lessonDraft()).success).toBe(true);
  });

  it.each([
    ["too few questions", (d) => ({ ...d, questions: d.questions.slice(0, 4) })],
    ["3 options", (d) => ({ ...d, questions: [{ ...mcq(1), options: ["a", "b", "c"] }, ...d.questions.slice(1)] })],
    ["all of the above", (d) => ({ ...d, questions: [mcq(1, { options: ["x", "y", "z", "All of the above"] }), ...d.questions.slice(1)] })],
    ["no true/false", (d) => ({ ...d, questions: [mcq(1), mcq(2), mcq(3), mcq(4), mcq(5)] })],
    ["mostly true/false", (d) => ({ ...d, questions: [mcq(1), tf(2), tf(3), tf(4), tf(5)] })],
    ["objective out of range", (d) => ({ ...d, questions: [mcq(1, { objectiveIndex: 5 }), ...d.questions.slice(1)] })],
    ["objective not covered", (d) => ({ ...d, questions: d.questions.map((q) => ({ ...q, objectiveIndex: 0 })) })],
    ["duplicate options", (d) => ({ ...d, questions: [mcq(1, { options: ["a", "a", "b", "c"] }), ...d.questions.slice(1)] })],
  ])("rejects %s", (_name, mutate) => {
    expect(schema.safeParse(mutate(lessonDraft())).success).toBe(false);
  });
});

describe("finalExamDraftSchema", () => {
  const exam = (moduleOf) => ({
    title: "Final exam",
    questions: Array.from({ length: 16 }, (_, i) =>
      i % 4 === 0
        ? { ...tf(i, i % 8 === 0), moduleId: moduleOf(i), outcomeIndex: 0, difficulty: ["easy", "medium", "hard"][i % 3] }
        : { ...mcq(i), moduleId: moduleOf(i), outcomeIndex: 0 },
    ),
  });
  const schema = finalExamDraftSchema({ moduleIds: ["m1", "m2"], outcomeCount: 3 });

  it("accepts an exam covering every module", () => {
    expect(schema.safeParse(exam((i) => (i % 2 ? "m2" : "m1"))).success).toBe(true);
  });
  it("rejects an exam that skips a module", () => {
    expect(schema.safeParse(exam(() => "m1")).success).toBe(false);
  });
  it("rejects unknown modules", () => {
    expect(schema.safeParse(exam(() => "m9")).success).toBe(false);
  });
});

describe("prompts", () => {
  const content = {
    markdown: "# Lesson\nBody",
    keyPoints: ["Point one"],
    examples: [],
    glossary: [{ term: "API", definition: "Interface" }],
    summary: "Summary text",
    activity: "",
    readingMinutes: 5,
  };

  it("lesson quiz request states language, level, objectives and the material", () => {
    const r = lessonQuizRequest({
      language: "ar",
      level: "intermediate",
      courseTitle: "Course",
      lessonTitle: "Lesson",
      objectives: ["Explain X", "Apply Y"],
      content,
    });
    expect(r.instructions).toMatch(/Arabic/);
    expect(r.instructions).toMatch(/intermediate/);
    expect(r.instructions).toMatch(/all of the above/);
    expect(r.prompt).toContain("1: Apply Y");
    expect(r.prompt).toContain("Point one");
    expect(r.prompt).toContain("<lesson_content>");
  });

  it("final exam request lists outcomes and module ids, within the 15-25 range", () => {
    const r = finalExamRequest({
      language: "en",
      level: "beginner",
      courseTitle: "Course",
      outcomes: ["Do A"],
      modules: [{ id: "m1", title: "Mod", lessons: [{ title: "L", keyPoints: ["kp"] }] }],
    });
    expect(r.instructions).toMatch(/English/);
    expect(r.prompt).toContain("[m1] Mod");
    expect(r.prompt).toContain("0: Do A");
    expect(r.target).toBeGreaterThanOrEqual(15);
    expect(r.target).toBeLessThanOrEqual(25);
  });
});

describe("view-model", () => {
  it("strips the lesson body and exposes only our own error", () => {
    const l = toClientLesson({
      id: "l",
      projectId: "p",
      moduleKey: "m1",
      lessonKey: "m1-l1",
      position: 0,
      title: "T",
      content: { markdown: "secret" },
      contentStatus: "ready",
      quiz: null,
      quizStatus: "failed",
      error: "quiz: timeout: slow",
    });
    expect(l).not.toHaveProperty("content");
    expect(l.contentReady).toBe(true);
    expect(l.quizError).toBe("timeout: slow");
    expect(toClientLesson({ ...l, content: null, error: "storyboard: x" }).quizError).toBeNull();
  });

  it("groups lessons by module in position order", () => {
    const groups = groupByModule(
      [
        { id: "b", moduleKey: "m2", position: 1 },
        { id: "a", moduleKey: "m1", position: 0 },
      ],
      { modules: [{ id: "m1", title: "One" }, { id: "m2", title: "Two" }] },
    );
    expect(groups.map((g) => g.title)).toEqual(["One", "Two"]);
  });
});

// --- service --------------------------------------------------------------------------------

const lessonContent = {
  markdown: "# Lesson\nLots of content.",
  keyPoints: ["kp1", "kp2"],
  examples: [],
  glossary: [],
  summary: "A summary",
  activity: "",
  readingMinutes: 8,
};
const syllabus = {
  finalProject: "",
  modules: [
    {
      id: "m1",
      title: "Module 1",
      summary: "",
      lessons: [{ id: "m1-l1", title: "Lesson 1", summary: "", objectives: ["Obj A", "Obj B"], durationMinutes: 10, kind: "lecture" }],
    },
    {
      id: "m2",
      title: "Module 2",
      summary: "",
      lessons: [{ id: "m2-l1", title: "Lesson 2", summary: "S2", objectives: [], durationMinutes: 10, kind: "lecture" }],
    },
  ],
};
const project = (extra = {}) => ({
  id: PROJECT_ID,
  title: "Course",
  idea: "idea",
  language: "en",
  level: "beginner",
  audience: "",
  brief: { level: "intermediate", audience: "devs", outcomes: ["Outcome 1", "Outcome 2"] },
  syllabus,
  finalExam: null,
  ...extra,
});
const lesson = (extra = {}) => ({
  id: LESSON_ID,
  projectId: PROJECT_ID,
  moduleKey: "m1",
  lessonKey: "m1-l1",
  position: 0,
  title: "Lesson 1",
  content: lessonContent,
  contentStatus: "ready",
  quiz: null,
  quizStatus: "empty",
  error: null,
  ...extra,
});

beforeEach(() => {
  vi.mocked(hasOpenRouter).mockReturnValue(true);
  vi.mocked(studioSession).mockResolvedValue({ user: { id: "u" } });
  vi.mocked(getStudioLesson).mockResolvedValue(lesson());
  vi.mocked(getStudioProject).mockResolvedValue(project());
  vi.mocked(listStudioLessons).mockResolvedValue([lesson()]);
  vi.mocked(updateStudioLesson).mockImplementation(async (id, patch) => ({ ok: true, lesson: { ...lesson(), ...patch } }));
  vi.mocked(updateStudioProject).mockImplementation(async (id, patch) => ({ ok: true, project: { ...project(), ...patch } }));
});

describe("generateLessonQuiz", () => {
  it("validates the id", async () => {
    expect(await generateLessonQuiz("nope")).toEqual({ ok: false, reason: "invalid" });
  });

  it("requires a session", async () => {
    vi.mocked(studioSession).mockResolvedValue(null);
    expect(await generateLessonQuiz(LESSON_ID)).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("is not_found for lessons of other instructors' projects", async () => {
    vi.mocked(getStudioProject).mockResolvedValue(null);
    expect(await generateLessonQuiz(LESSON_ID)).toEqual({ ok: false, reason: "not_found" });
  });

  it("requires ready content", async () => {
    vi.mocked(getStudioLesson).mockResolvedValue(lesson({ contentStatus: "generating" }));
    expect(await generateLessonQuiz(LESSON_ID)).toEqual({ ok: false, reason: "invalid" });
    expect(updateStudioLesson).not.toHaveBeenCalled();
  });

  it("reports not_configured without touching the lesson", async () => {
    vi.mocked(hasOpenRouter).mockReturnValue(false);
    expect(await generateLessonQuiz(LESSON_ID)).toEqual({ ok: false, reason: "not_configured" });
    expect(updateStudioLesson).not.toHaveBeenCalled();
  });

  it("generates with the writer, shuffles, validates and saves", async () => {
    vi.mocked(generateStructured).mockResolvedValue({ data: lessonDraft(), model: "m" });
    const result = await generateLessonQuiz(LESSON_ID);
    expect(result.ok).toBe(true);

    const call = vi.mocked(generateStructured).mock.calls[0][0];
    expect(call.role).toBe("writer");
    expect(call.instructions).toMatch(/English/);
    expect(call.instructions).toMatch(/intermediate/);

    const updates = vi.mocked(updateStudioLesson).mock.calls.map((c) => c[1]);
    expect(updates[0]).toEqual({ quizStatus: "generating" });
    expect(updates[1].quizStatus).toBe("ready");
    const quiz = updates[1].quiz;
    expect(QuizSchema.safeParse(quiz).success).toBe(true);
    expect(quiz.questions).toHaveLength(6);
    expect(quiz.questions[0].objective).toBe("Obj B");
    expect(quiz.questions.find((q) => q.type === "true_false").options).toEqual(["True", "False"]);
    for (const q of quiz.questions.filter((x) => x.type === "mcq")) expect(q.options[q.answerIndex]).toMatch(/^Right/);
    // Not every correct answer stays in position 0.
    expect(new Set(quiz.questions.filter((x) => x.type === "mcq").map((q) => q.answerIndex)).size).toBeGreaterThan(1);
    // Deterministic: the same draft gives the same quiz.
    vi.mocked(updateStudioLesson).mockClear();
    await generateLessonQuiz(LESSON_ID);
    expect(vi.mocked(updateStudioLesson).mock.calls[1][1].quiz).toEqual(quiz);
  });

  it("marks failure with a prefixed error and returns the AI reason", async () => {
    vi.mocked(generateStructured).mockRejectedValue(new StudioAIError("timeout", "slow"));
    expect(await generateLessonQuiz(LESSON_ID)).toEqual({ ok: false, reason: "timeout" });
    const last = vi.mocked(updateStudioLesson).mock.calls.at(-1)[1];
    expect(last).toEqual({ quizStatus: "failed", error: "quiz: timeout: slow" });
  });

  it("keeps an existing quiz ready when regeneration fails", async () => {
    vi.mocked(getStudioLesson).mockResolvedValue(lesson({ quiz: { title: "old" }, quizStatus: "ready" }));
    vi.mocked(generateStructured).mockRejectedValue(new StudioAIError("unavailable"));
    expect(await generateLessonQuiz(LESSON_ID)).toEqual({ ok: false, reason: "unavailable" });
    expect(vi.mocked(updateStudioLesson).mock.calls.at(-1)[1].quizStatus).toBe("ready");
  });

  it("clears only its own error on success", async () => {
    vi.mocked(generateStructured).mockResolvedValue({ data: lessonDraft(), model: "m" });
    vi.mocked(getStudioLesson).mockResolvedValue(lesson({ error: "storyboard: boom" }));
    await generateLessonQuiz(LESSON_ID);
    expect(vi.mocked(updateStudioLesson).mock.calls[1][1]).not.toHaveProperty("error");

    vi.mocked(updateStudioLesson).mockClear();
    vi.mocked(getStudioLesson).mockResolvedValue(lesson({ error: "quiz: timeout" }));
    await generateLessonQuiz(LESSON_ID);
    expect(vi.mocked(updateStudioLesson).mock.calls[1][1].error).toBeNull();
  });
});

describe("generateFinalExam", () => {
  const examDraft = {
    title: "Final",
    questions: Array.from({ length: 16 }, (_, i) => ({
      ...(i % 4 === 0 ? tf(i, i % 8 === 0) : mcq(i)),
      difficulty: ["easy", "medium", "hard"][i % 3],
      moduleId: i % 2 ? "m2" : "m1",
      outcomeIndex: i % 2,
    })),
  };

  it("requires a syllabus", async () => {
    vi.mocked(getStudioProject).mockResolvedValue(project({ syllabus: null }));
    expect(await generateFinalExam(PROJECT_ID)).toEqual({ ok: false, reason: "invalid" });
  });

  it("uses the planner over every module and saves final_exam", async () => {
    vi.mocked(generateStructured).mockResolvedValue({ data: examDraft, model: "m" });
    const result = await generateFinalExam(PROJECT_ID);
    expect(result.ok).toBe(true);
    const call = vi.mocked(generateStructured).mock.calls[0][0];
    expect(call.role).toBe("planner");
    expect(call.prompt).toContain("[m2] Module 2");
    expect(call.prompt).toContain("kp1");
    const saved = vi.mocked(updateStudioProject).mock.calls[0][1].finalExam;
    expect(QuizSchema.safeParse(saved).success).toBe(true);
    expect(saved.questions[0].id).toBe("fe1");
    expect(saved.questions[1].objective).toBe("Outcome 2");
    expect(result.finalExam).toEqual(saved);
  });

  it("returns the AI failure reason", async () => {
    vi.mocked(generateStructured).mockRejectedValue(new StudioAIError("invalid_output"));
    expect(await generateFinalExam(PROJECT_ID)).toEqual({ ok: false, reason: "invalid_output" });
    expect(updateStudioProject).not.toHaveBeenCalled();
  });

  it("examModules uses lesson content only when it is ready", () => {
    const mods = examModules(syllabus, [lesson(), lesson({ id: "x", moduleKey: "m2", lessonKey: "m2-l1", contentStatus: "failed" })]);
    expect(mods[0].lessons[0].keyPoints).toEqual(["kp1", "kp2"]);
    expect(mods[1].lessons[0]).toMatchObject({ keyPoints: [], summary: "S2" });
  });
});

describe("saving edits", () => {
  const quiz = {
    title: "Edited",
    passingScore: 80,
    questions: [
      { id: "q1", type: "mcq", prompt: "P?", options: ["a", "b", "c"], answerIndex: 1, explanation: "E", difficulty: "easy", objective: "" },
    ],
  };

  it("saves a valid lesson quiz as ready", async () => {
    const r = await saveLessonQuiz(LESSON_ID, quiz);
    expect(r.ok).toBe(true);
    expect(vi.mocked(updateStudioLesson).mock.calls[0][1]).toMatchObject({ quiz, quizStatus: "ready" });
  });

  it("rejects an invalid quiz", async () => {
    expect(await saveLessonQuiz(LESSON_ID, { ...quiz, questions: [] })).toEqual({ ok: false, reason: "invalid" });
    expect(await saveFinalExam(PROJECT_ID, { title: "x" })).toEqual({ ok: false, reason: "invalid" });
    expect(updateStudioLesson).not.toHaveBeenCalled();
    expect(updateStudioProject).not.toHaveBeenCalled();
  });

  it("saves the final exam", async () => {
    const r = await saveFinalExam(PROJECT_ID, quiz);
    expect(r).toEqual({ ok: true, finalExam: expect.objectContaining({ title: "Edited", passingScore: 80 }) });
  });
});

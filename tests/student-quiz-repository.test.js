import { describe, it, expect, beforeEach, vi } from "vitest";

const state = {};
function reset() {
  state.user = { id: "me" };
  state.calls = [];
  state.results = {};
}

function builder(table) {
  const api = {};
  const chain =
    (name) =>
    (...args) => {
      state.calls.push({ table, name, args });
      return api;
    };
  for (const m of ["select", "eq", "not", "order", "maybeSingle"])
    api[m] = chain(m);
  api.then = (resolve) => {
    const r = state.results[`${table}.select`];
    resolve(typeof r === "function" ? r() : (r ?? { data: [], error: null }));
  };
  return api;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.user },
        error: state.user ? null : { message: "no" },
      }),
    },
    from: (t) => builder(t),
    rpc: async (name, args) => {
      state.calls.push({ table: "rpc", name, args: [args] });
      const r = state.results[`rpc.${name}`];
      return typeof r === "function" ? r() : (r ?? { data: null, error: null });
    },
  }),
}));

import {
  cleanAnswers,
  getAttemptResult,
  getQuizForStudent,
  listCourseQuizzes,
  quizFailure,
  startAttempt,
  submitAttempt,
  toScore,
} from "@/repositories/student-quiz-repository";

const COURSE = "22222222-2222-4222-8222-222222222222";
const QUIZ = "33333333-3333-4333-8333-333333333333";
const Q1 = "44444444-4444-4444-8444-444444444441";
const Q2 = "44444444-4444-4444-8444-444444444442";
const rpcCall = (name) =>
  state.calls.find((c) => c.table === "rpc" && c.name === name);

beforeEach(reset);

describe("helpers", () => {
  it.each([
    ["42501", "not_enrolled"],
    ["P0002", "not_found"],
    ["SQ001", "time_up"],
    ["SQ002", "already_submitted"],
    ["SQ003", "no_questions"],
    ["XX000", "unknown"],
  ])("maps database error %s to %s", (code, reason) => {
    expect(quizFailure({ code })).toEqual({ ok: false, reason });
  });

  it.each([
    ["75.00", 75],
    [33.333, 33],
    [140, 100],
    [-3, 0],
    [null, null],
    ["", null],
    ["x", null],
  ])("toScore(%j) is %j", (value, expected) => {
    expect(toScore(value)).toBe(expected);
  });

  it("keeps only string answers to uuid keys, trimmed and capped", () => {
    const long = "x".repeat(900);
    expect(
      cleanAnswers({
        [Q1]: "  4  ",
        [Q2]: long,
        "not-a-uuid": "a",
        [QUIZ]: 5,
        [COURSE]: "   ",
      }),
    ).toEqual({ [Q1]: "4", [Q2]: "x".repeat(500) });
    expect(cleanAnswers(["a"])).toEqual({});
    expect(cleanAnswers(null)).toEqual({});
  });
});

describe("course quiz list", () => {
  it("asks the database for this course and maps the student's results", async () => {
    state.results["rpc.list_course_quizzes_for_student"] = {
      data: [
        {
          id: QUIZ,
          title: "Unit 1",
          duration_minutes: 10,
          question_count: 4,
          attempt_count: 2,
          best_score: "75.00",
          last_score: "0.00",
          last_submitted_at: "2026-10-08T00:00:00Z",
        },
      ],
      error: null,
    };
    const list = await listCourseQuizzes(COURSE);
    expect(rpcCall("list_course_quizzes_for_student").args[0]).toEqual({
      p_course_id: COURSE,
    });
    expect(list[0]).toMatchObject({
      id: QUIZ,
      durationMinutes: 10,
      questionCount: 4,
      attemptCount: 2,
      bestScore: 75,
      lastScore: 0,
    });
  });

  it("is empty on error or when signed out", async () => {
    state.results["rpc.list_course_quizzes_for_student"] = {
      data: null,
      error: { code: "42501" },
    };
    expect(await listCourseQuizzes(COURSE)).toEqual([]);
    state.user = null;
    expect(await listCourseQuizzes(COURSE)).toEqual([]);
  });
});

describe("quiz page", () => {
  const quizPayload = {
    quiz: {
      id: QUIZ,
      course_id: COURSE,
      title: "Unit 1",
      duration_minutes: 10,
      question_count: 2,
    },
    open_attempt: {
      id: "a1",
      started_at: "2026-10-08T00:00:00Z",
      deadline: "2026-10-08T00:10:00Z",
      questions: [
        { id: Q1, text: "2+2?", type: "mcq", options: ["3", "4"] },
        // even if a field like this ever came back, it must not reach the page
        { id: Q2, text: "Lang?", type: "short_answer", correct_answer: "x" },
      ],
    },
    now: "2026-10-08T00:01:00Z",
  };

  it("maps the attempt in progress without any correct answer", async () => {
    state.results["rpc.get_quiz_for_student"] = {
      data: quizPayload,
      error: null,
    };
    state.results["quiz_attempts.select"] = {
      data: [{ id: "old", score: "50.00", submitted_at: "2026-10-07" }],
      error: null,
    };
    const quiz = await getQuizForStudent(QUIZ);
    expect(quiz).toMatchObject({
      id: QUIZ,
      courseId: COURSE,
      durationMinutes: 10,
      questionCount: 2,
      serverNow: "2026-10-08T00:01:00Z",
    });
    expect(quiz.openAttempt.deadline).toBe("2026-10-08T00:10:00Z");
    expect(JSON.stringify(quiz)).not.toContain("correct");
    expect(quiz.openAttempt.questions[1].options).toEqual([]);
    expect(quiz.attempts).toEqual([
      { id: "old", score: 50, submittedAt: "2026-10-07" },
    ]);
  });

  it("only lists the caller's own submitted attempts", async () => {
    state.results["rpc.get_quiz_for_student"] = {
      data: quizPayload,
      error: null,
    };
    await getQuizForStudent(QUIZ);
    const eqs = state.calls
      .filter((c) => c.table === "quiz_attempts" && c.name === "eq")
      .map((c) => c.args);
    expect(eqs).toContainEqual(["student_id", "me"]);
    expect(
      state.calls.find((c) => c.table === "quiz_attempts" && c.name === "not")
        .args,
    ).toEqual(["submitted_at", "is", null]);
  });

  it("returns null when the quiz isn't available to the caller", async () => {
    state.results["rpc.get_quiz_for_student"] = {
      data: null,
      error: { code: "P0002" },
    };
    expect(await getQuizForStudent(QUIZ)).toBe(null);
  });
});

describe("results", () => {
  it("reads the graded snapshot of the caller's submitted attempt", async () => {
    state.results["quiz_attempts.select"] = {
      data: {
        id: "a1",
        quiz_id: QUIZ,
        score: "50.00",
        submitted_at: "2026-10-08",
        answers: [
          {
            question_id: Q1,
            question_text: "2+2?",
            type: "mcq",
            options: ["3", "4"],
            answer: "4",
            correct_answer: "4",
            is_correct: true,
          },
          {
            question_id: Q2,
            question_text: "Lang?",
            type: "short_answer",
            options: [],
            answer: null,
            correct_answer: "Python",
            is_correct: false,
          },
        ],
      },
      error: null,
    };
    const r = await getAttemptResult("a1");
    expect(r).toMatchObject({
      id: "a1",
      quizId: QUIZ,
      score: 50,
      correctCount: 1,
      total: 2,
    });
    expect(r.items[1]).toMatchObject({
      answer: null,
      correctAnswer: "Python",
      isCorrect: false,
    });
    const eqs = state.calls
      .filter((c) => c.table === "quiz_attempts" && c.name === "eq")
      .map((c) => c.args);
    expect(eqs).toContainEqual(["student_id", "me"]);
  });

  it("returns null for an attempt that isn't the caller's or isn't submitted", async () => {
    state.results["quiz_attempts.select"] = { data: null, error: null };
    expect(await getAttemptResult("a1")).toBe(null);
  });
});

describe("start / submit", () => {
  it("starts through the database function with only the quiz id", async () => {
    state.results["rpc.start_quiz_attempt"] = { data: "a1", error: null };
    expect(await startAttempt(QUIZ)).toEqual({ ok: true, attemptId: "a1" });
    expect(rpcCall("start_quiz_attempt").args[0]).toEqual({
      p_quiz_id: QUIZ,
    });
  });

  it("submits the answers for server-side grading, never a score or student id", async () => {
    state.results["rpc.submit_quiz_attempt"] = {
      data: { attempt_id: "a1", score: "75.00", correct: 3, total: 4 },
      error: null,
    };
    expect(await submitAttempt("a1", { [Q1]: "4" })).toEqual({
      ok: true,
      attemptId: "a1",
      score: 75,
    });
    expect(rpcCall("submit_quiz_attempt").args[0]).toEqual({
      p_attempt_id: "a1",
      p_answers: { [Q1]: "4" },
    });
  });

  it("explains a late submission", async () => {
    state.results["rpc.submit_quiz_attempt"] = {
      data: null,
      error: { code: "SQ001" },
    };
    expect(await submitAttempt("a1", {})).toEqual({
      ok: false,
      reason: "time_up",
    });
  });

  it("refuses when signed out", async () => {
    state.user = null;
    expect(await startAttempt(QUIZ)).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
    expect(await submitAttempt("a1", {})).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
    expect(state.calls.find((c) => c.table === "rpc")).toBeUndefined();
  });
});

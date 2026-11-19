import { describe, it, expect, beforeEach, vi } from "vitest";

const state = {};
function reset() {
  state.user = { id: "me" };
  state.calls = [];
  state.results = {};
}

function builder(table) {
  let op = "select";
  const api = {};
  const chain =
    (name) =>
    (...args) => {
      state.calls.push({ table, op, name, args });
      return api;
    };
  for (const m of ["select", "eq", "order", "limit", "single", "maybeSingle"])
    api[m] = chain(m);
  for (const m of ["insert", "update", "delete"]) {
    api[m] = (...args) => {
      op = m;
      state.calls.push({ table, op, name: m, args });
      return api;
    };
  }
  api.then = (resolve) => {
    const r = state.results[`${table}.${op}`];
    resolve(typeof r === "function" ? r() : (r ?? { data: null, error: null }));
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
      return r ?? { data: null, error: null };
    },
  }),
}));

import {
  addQuestion,
  createSurvey,
  getSurvey,
  mapResults,
  setSurveyStatus,
  surveyFailure,
} from "@/repositories/survey-repository";
import {
  getCourseSurvey,
  studentSurveyFailure,
  submitSurvey,
} from "@/repositories/student-survey-repository";

const COURSE = "22222222-2222-4222-8222-222222222222";
const ownCourse = { data: { id: COURSE }, error: null };
const surveyRow = {
  data: {
    id: "s1",
    course_id: COURSE,
    status: "draft",
    is_required: true,
    courses: { instructor_id: "me" },
  },
  error: null,
};

beforeEach(reset);

describe("instructor survey", () => {
  it.each([
    ["SV001", "locked"],
    ["42501", "forbidden"],
    ["23514", "invalid"],
    ["XX000", "unknown"],
  ])("maps database error %s to %s", (code, reason) => {
    expect(surveyFailure({ code })).toEqual({ ok: false, reason });
  });

  it("is null for someone else's course", async () => {
    state.results["courses.select"] = { data: null, error: null };
    expect(await getSurvey(COURSE)).toBe(null);
  });

  it("returns { survey: null } when the course has no survey yet", async () => {
    state.results["courses.select"] = ownCourse;
    expect(await getSurvey(COURSE)).toEqual({ survey: null });
  });

  it("reads questions and locks them once there is a response", async () => {
    state.results["courses.select"] = ownCourse;
    state.results["surveys.select"] = surveyRow;
    state.results["survey_questions.select"] = {
      data: [{ id: "q1", type: "rating", text: "Rate", options: [], order: 0 }],
      error: null,
    };
    state.results["rpc.get_survey_results"] = {
      data: { response_count: 2, min_responses: 5, questions: null },
      error: null,
    };
    const { survey } = await getSurvey(COURSE);
    expect(survey).toMatchObject({
      id: "s1",
      status: "draft",
      isRequired: true,
      locked: true,
      results: { responseCount: 2, minResponses: 5, questions: null },
    });
    expect(survey.questions[0]).toMatchObject({ id: "q1", type: "rating" });
  });

  it("maps aggregated results (numbers may arrive as strings)", () => {
    const r = mapResults({
      response_count: 5,
      min_responses: 5,
      questions: [
        {
          id: "q1",
          type: "rating",
          text: "Rate",
          options: [],
          answered: 5,
          average: "3.60",
          distribution: [0, 1, 1, 2, 1],
        },
        {
          id: "q2",
          type: "multiple_choice",
          text: "Best?",
          options: ["A", "B"],
          answered: 5,
          counts: [3, 2],
        },
        {
          id: "q3",
          type: "open_text",
          text: "Say",
          answered: 1,
          texts: ["hi"],
        },
      ],
    });
    expect(r.questions[0]).toMatchObject({
      average: 3.6,
      distribution: [0, 1, 1, 2, 1],
    });
    expect(r.questions[1].counts).toEqual([3, 2]);
    expect(r.questions[2].texts).toEqual(["hi"]);
  });

  it("maps the fixed platform section of the results, in both languages", () => {
    const r = mapResults({
      response_count: 5,
      min_responses: 5,
      questions: [],
      platform_questions: [
        {
          id: "p1",
          type: "rating",
          text_en: "How easy was Sanad to use?",
          text_ar: "ما مدى سهولة استخدام سند؟",
          options: [],
          answered: 5,
          average: "4.20",
          distribution: [0, 0, 1, 2, 2],
        },
      ],
    });
    expect(r.platformQuestions).toHaveLength(1);
    expect(r.platformQuestions[0]).toMatchObject({
      id: "p1",
      type: "rating",
      textEn: "How easy was Sanad to use?",
      textAr: "ما مدى سهولة استخدام سند؟",
      average: 4.2,
      distribution: [0, 0, 1, 2, 2],
    });
  });

  it("keeps the platform section hidden below the minimum responses", () => {
    const r = mapResults({
      response_count: 2,
      min_responses: 5,
      questions: null,
    });
    expect(r.platformQuestions).toBe(null);
  });

  it("creating twice is fine (one survey per course)", async () => {
    state.results["courses.select"] = ownCourse;
    state.results["surveys.insert"] = { data: null, error: { code: "23505" } };
    expect(await createSurvey(COURSE)).toEqual({ ok: true });
  });

  it("won't publish a survey without questions", async () => {
    state.results["surveys.select"] = surveyRow;
    state.results["survey_questions.select"] = { count: 0, error: null };
    expect(await setSurveyStatus(COURSE, "published")).toEqual({
      ok: false,
      reason: "no_questions",
    });
  });

  it("adds a question at the end and explains a locked survey", async () => {
    state.results["surveys.select"] = surveyRow;
    state.results["survey_questions.select"] = {
      data: { order: 2 },
      error: null,
    };
    state.results["survey_questions.insert"] = {
      data: null,
      error: { code: "SV001" },
    };
    expect(
      await addQuestion({
        courseId: COURSE,
        question: { type: "open_text", text: "Comments", options: [] },
      }),
    ).toEqual({ ok: false, reason: "locked" });
    const insert = state.calls.find((c) => c.name === "insert");
    expect(insert.args[0]).toEqual({
      survey_id: "s1",
      type: "open_text",
      text: "Comments",
      options: [],
      order: 3,
    });
  });
});

describe("student survey", () => {
  it.each([
    ["42501", "not_enrolled"],
    ["P0002", "not_found"],
    ["SV002", "not_completed"],
    ["SV003", "already_submitted"],
    ["SV004", "invalid_answers"],
    ["XX000", "unknown"],
  ])("maps database error %s to %s", (code, reason) => {
    expect(studentSurveyFailure({ code })).toEqual({ ok: false, reason });
  });

  it("is null when there is no published survey", async () => {
    state.results["surveys.select"] = { data: null, error: null };
    expect(await getCourseSurvey(COURSE)).toBe(null);
  });

  it("is open once every material is done, and shows when it was sent", async () => {
    state.results["surveys.select"] = {
      data: { id: "s1", is_required: false, status: "published" },
      error: null,
    };
    state.results["survey_questions.select"] = {
      data: [{ id: "q1", type: "rating", text: "Rate", options: [] }],
      error: null,
    };
    state.results["survey_responses.select"] = { data: null, error: null };
    state.results["progress.select"] = {
      data: { progress_percent: "100.00" },
      error: null,
    };
    state.results["course_materials.select"] = { count: 3, error: null };
    const s = await getCourseSurvey(COURSE);
    expect(s).toMatchObject({ id: "s1", completed: true, submittedAt: null });
  });

  it("adds the fixed platform section after the instructor's questions (UC23)", async () => {
    state.results["surveys.select"] = {
      data: { id: "s1", is_required: false, status: "published" },
      error: null,
    };
    state.results["survey_questions.select"] = {
      data: [{ id: "q1", type: "rating", text: "Rate", options: [] }],
      error: null,
    };
    state.results["platform_survey_questions.select"] = {
      data: [
        {
          id: "p1",
          type: "rating",
          text_en: "How easy was Sanad to use?",
          text_ar: "ما مدى سهولة استخدام سند؟",
          options: [],
        },
        {
          id: "p5",
          type: "open_text",
          text_en: "What should we improve in Sanad?",
          text_ar: "ما الذي يجب أن نحسّنه في سند؟",
          options: null,
        },
      ],
      error: null,
    };
    state.results["course_materials.select"] = { count: 0, error: null };
    const s = await getCourseSurvey(COURSE);
    expect(s.questions.map((q) => q.id)).toEqual(["q1"]);
    expect(s.platformQuestions).toEqual([
      {
        id: "p1",
        type: "rating",
        textEn: "How easy was Sanad to use?",
        textAr: "ما مدى سهولة استخدام سند؟",
        options: [],
      },
      {
        id: "p5",
        type: "open_text",
        textEn: "What should we improve in Sanad?",
        textAr: "ما الذي يجب أن نحسّنه في سند؟",
        options: [],
      },
    ]);
  });

  it("stays locked until the materials are done", async () => {
    state.results["surveys.select"] = {
      data: { id: "s1", is_required: true, status: "published" },
      error: null,
    };
    state.results["survey_questions.select"] = {
      data: [{ id: "q1", type: "rating", text: "Rate", options: [] }],
      error: null,
    };
    state.results["progress.select"] = {
      data: { progress_percent: "50.00" },
      error: null,
    };
    state.results["course_materials.select"] = { count: 2, error: null };
    expect((await getCourseSurvey(COURSE)).completed).toBe(false);
  });

  it("submits through the database function, never with a student id", async () => {
    state.results["rpc.submit_course_survey"] = {
      data: "2026-10-08T00:00:00Z",
      error: null,
    };
    expect(await submitSurvey(COURSE, { q1: 5 })).toEqual({
      ok: true,
      submittedAt: "2026-10-08T00:00:00Z",
    });
    const call = state.calls.find((c) => c.table === "rpc");
    expect(call.args[0]).toEqual({ p_course_id: COURSE, p_answers: { q1: 5 } });
  });

  it("refuses when signed out", async () => {
    state.user = null;
    expect(await submitSurvey(COURSE, {})).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
  });
});

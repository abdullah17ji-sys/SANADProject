import { describe, it, expect, beforeEach, vi } from "vitest";

const state = {};
function reset() {
  state.user = { id: "me" };
  state.slug = null;
  state.calls = [];
  state.result = { data: null, error: null };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.user },
        error: state.user ? null : { message: "no" },
      }),
    },
    rpc: async (name, args) => {
      state.calls.push({ name, args });
      return state.result;
    },
  }),
}));
vi.mock("@/repositories/academy-repository", () => ({
  currentAcademySlug: async () => state.slug,
}));

import {
  EMPTY_DASHBOARD,
  getStudentDashboard,
  mapStudentDashboard,
} from "@/repositories/student-dashboard-repository";
import {
  LIMITS,
  continueCourses,
  courseHref,
  filterCourses,
  learningSummary,
  todoHref,
} from "@/lib/dashboard/student-home";

beforeEach(reset);

const PAYLOAD = {
  academy: { name: "سند", slug: "sanad" },
  stats: {
    enrolled: 3,
    completed: 1,
    in_progress: 2,
    certificates: 1,
    avg_quiz_score: 72,
  },
  courses: [
    {
      id: "c1",
      title: "بايثون",
      category: null,
      status: "published",
      academy_name: "سند",
      academy_slug: "sanad",
      enrolled_at: "2026-10-20T10:00:00Z",
      progress_percent: 40,
      materials_total: 5,
      materials_done: 2,
      completed: false,
    },
  ],
  todo: [
    {
      kind: "quiz_retry",
      course_id: "c1",
      course_title: "بايثون",
      quiz_id: "q1",
      quiz_title: "Unit 1",
      best_score: "55.00",
      min_score: "70.00",
    },
    { kind: "something_new", course_id: "c1" },
  ],
  certificates: [
    {
      code: "mAObgSC85EuT",
      course_title: "HTML",
      academy_name: "سند",
      issue_date: "2026-10-18T09:00:00Z",
      status: "valid",
    },
  ],
};

describe("mapStudentDashboard", () => {
  it("maps the database payload to the page's shape", () => {
    const d = mapStudentDashboard(PAYLOAD);
    expect(d.academy).toEqual({ name: "سند", slug: "sanad" });
    expect(d.stats).toEqual({
      enrolled: 3,
      completed: 1,
      inProgress: 2,
      certificates: 1,
      avgQuizScore: 72,
    });
    expect(d.courses[0]).toEqual({
      id: "c1",
      title: "بايثون",
      category: "",
      archived: false,
      academyName: "سند",
      academySlug: "sanad",
      enrolledAt: "2026-10-20T10:00:00Z",
      progressPercent: 40,
      materialsTotal: 5,
      materialsDone: 2,
      completed: false,
    });
    expect(d.certificates[0]).toMatchObject({
      code: "mAObgSC85EuT",
      courseTitle: "HTML",
    });
  });

  it("turns numeric strings into whole numbers and skips unknown to-do kinds", () => {
    const d = mapStudentDashboard(PAYLOAD);
    expect(d.todo).toEqual([
      {
        kind: "quiz_retry",
        courseId: "c1",
        courseTitle: "بايثون",
        quizId: "q1",
        quizTitle: "Unit 1",
        bestScore: 55,
        minScore: 70,
      },
    ]);
  });

  it("keeps 'no quiz taken yet' apart from a score of 0", () => {
    expect(
      mapStudentDashboard({ stats: { avg_quiz_score: null } }).stats
        .avgQuizScore,
    ).toBe(null);
    expect(
      mapStudentDashboard({ stats: { avg_quiz_score: 0 } }).stats.avgQuizScore,
    ).toBe(0);
  });

  it("is a safe empty dashboard for missing or broken data", () => {
    expect(EMPTY_DASHBOARD).toEqual({
      academy: null,
      stats: {
        enrolled: 0,
        completed: 0,
        inProgress: 0,
        certificates: 0,
        avgQuizScore: null,
      },
      courses: [],
      todo: [],
      certificates: [],
    });
    expect(mapStudentDashboard({ courses: "oops", todo: null })).toEqual(
      EMPTY_DASHBOARD,
    );
  });

  it("clamps progress to 0–100", () => {
    const d = mapStudentDashboard({
      courses: [
        { id: "a", progress_percent: 140 },
        { id: "b", progress_percent: -5 },
      ],
    });
    expect(d.courses.map((c) => c.progressPercent)).toEqual([100, 0]);
  });
});

describe("getStudentDashboard", () => {
  it("returns the empty dashboard when signed out, without calling the database", async () => {
    state.user = null;
    expect(await getStudentDashboard()).toEqual(EMPTY_DASHBOARD);
    expect(state.calls).toEqual([]);
  });

  it("passes the current academy subdomain so the page shows only that academy", async () => {
    state.slug = "sanad";
    state.result = { data: PAYLOAD, error: null };
    const d = await getStudentDashboard();
    expect(state.calls).toEqual([
      { name: "student_dashboard", args: { p_academy_slug: "sanad" } },
    ]);
    expect(d.stats.enrolled).toBe(3);
  });

  it("asks for every course on the main site", async () => {
    await getStudentDashboard();
    expect(state.calls[0].args).toEqual({ p_academy_slug: null });
  });

  it("falls back to the empty dashboard when the database call fails", async () => {
    state.result = { data: null, error: { code: "42501" } };
    expect(await getStudentDashboard()).toEqual(EMPTY_DASHBOARD);
  });
});

describe("student home links", () => {
  it("opens an enrolled course straight into its lessons, on any site", () => {
    expect(courseHref("c1")).toBe("/dashboard/learning/c1");
    expect(courseHref("c1", { onAcademySite: true })).toBe(
      "/dashboard/learning/c1",
    );
  });

  it("sends each to-do item to the right page", () => {
    const base = { courseId: "c1", quizId: "q1" };
    expect(todoHref({ ...base, kind: "quiz_new" })).toBe(
      "/dashboard/explore/c1/quizzes/q1",
    );
    expect(todoHref({ ...base, kind: "quiz_retry" })).toBe(
      "/dashboard/explore/c1/quizzes/q1",
    );
    expect(todoHref({ ...base, kind: "survey" })).toBe(
      "/dashboard/explore/c1/survey",
    );
    // Opening the course is what issues a ready certificate.
    expect(todoHref({ ...base, kind: "certificate_ready" })).toBe(
      "/dashboard/explore/c1",
    );
    expect(
      todoHref({ ...base, kind: "certificate_ready" }, { onAcademySite: true }),
    ).toBe("/courses/c1");
  });

  it("'Continue learning' skips finished and archived courses and is capped", () => {
    const courses = [
      { id: "done", completed: true, archived: false },
      { id: "old", completed: false, archived: true },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `c${i}`,
        completed: false,
        archived: false,
      })),
    ];
    const shown = continueCourses(courses);
    expect(shown).toHaveLength(LIMITS.continue);
    expect(shown.map((c) => c.id)).toEqual(["c0", "c1", "c2", "c3"]);
  });
});

describe("learning page profile", () => {
  const courses = [
    {
      id: "a",
      completed: true,
      progressPercent: 100,
      materialsDone: 4,
      materialsTotal: 4,
    },
    {
      id: "b",
      completed: false,
      progressPercent: 25,
      materialsDone: 1,
      materialsTotal: 4,
    },
    {
      id: "c",
      completed: false,
      progressPercent: 0,
      materialsDone: 0,
      materialsTotal: 0,
    },
  ];

  it("filters courses by tab", () => {
    expect(filterCourses(courses, "all").map((c) => c.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(filterCourses(courses, "inProgress").map((c) => c.id)).toEqual([
      "b",
      "c",
    ]);
    expect(filterCourses(courses, "completed").map((c) => c.id)).toEqual(["a"]);
  });

  it("averages course progress and sums materials", () => {
    expect(learningSummary(courses)).toEqual({
      overallPercent: 42,
      materialsDone: 5,
      materialsTotal: 8,
    });
    expect(learningSummary([])).toEqual({
      overallPercent: 0,
      materialsDone: 0,
      materialsTotal: 0,
    });
  });
});

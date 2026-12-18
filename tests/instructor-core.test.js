import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Phase 5 (instructor core): home, courses, students and the seven course tabs.
vi.mock("next-intl", () => ({
  useTranslations: (ns) => {
    const t = (key, vals) =>
      vals ? `${ns}.${key}(${Object.values(vals).join(",")})` : `${ns}.${key}`;
    t.raw = (key) => `${ns}.${key}`;
    return t;
  },
  useLocale: () => "en",
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/live/live-call-provider", () => ({
  useLiveCall: () => null,
}));
const noop = async () => ({});
vi.mock("@/app/dashboard/courses/actions", () => ({
  createAcademyAction: noop,
  makeAcademyVisibleAction: noop,
  createCourseAction: noop,
  updateCourseAction: noop,
  deleteCourseAction: noop,
  recordMaterialAction: noop,
  deleteMaterialAction: noop,
  replaceMaterialAction: noop,
  reorderMaterialsAction: noop,
  setMaterialAiAction: noop,
  retryMaterialAiAction: noop,
  setCourseStatusAction: noop,
}));
vi.mock("@/app/dashboard/courses/[courseId]/quizzes/actions", () => ({
  createQuizAction: noop,
}));
vi.mock("@/app/dashboard/courses/[courseId]/live/actions", () => ({
  cancelSessionAction: noop,
  saveSessionAction: noop,
}));
vi.mock("@/app/dashboard/courses/[courseId]/survey/actions", () => ({
  addSurveyQuestionAction: noop,
  createSurveyAction: noop,
  deleteSurveyQuestionAction: noop,
  reorderSurveyQuestionsAction: noop,
  setSurveyRequiredAction: noop,
  setSurveyStatusAction: noop,
  summarizeAnswersAction: noop,
  updateSurveyQuestionAction: noop,
}));
vi.mock("@/app/dashboard/courses/[courseId]/certificate/actions", () => ({
  disableCertificatesAction: noop,
  removeSignatureAction: noop,
  saveCertificateSettingsAction: noop,
  setCertificateStatusAction: noop,
  setSignatureAction: noop,
}));

const { SectionCard } = await import("@/components/courses/section-card");
const { StatusBadge } = await import("@/components/courses/status-badge");
const { FormAlert } = await import("@/components/courses/form-alert");
const { RowActions } = await import("@/components/courses/row-actions");
const { InstructorOverview } =
  await import("@/components/dashboard/instructor-overview");
const { CoursesView } = await import("@/app/dashboard/courses/courses-view");
const { AcademyStudentsView } =
  await import("@/app/dashboard/students/academy-students-view");
const { CourseOverviewView } =
  await import("@/app/dashboard/courses/[courseId]/course-overview-view");
const { MaterialsManager } =
  await import("@/components/courses/materials-manager");
const { QuizzesView } =
  await import("@/app/dashboard/courses/[courseId]/quizzes/quizzes-view");
const { InstructorLiveView } =
  await import("@/app/dashboard/courses/[courseId]/live/instructor-live-view");
const { SurveyEditor } =
  await import("@/app/dashboard/courses/[courseId]/survey/survey-editor");
const { CertificateSettings } =
  await import("@/app/dashboard/courses/[courseId]/certificate/certificate-settings");
const { StudentsView } =
  await import("@/app/dashboard/courses/[courseId]/students/students-view");

import en from "@/lib/i18n/messages/en.json";
import ar from "@/lib/i18n/messages/ar.json";

const html = (el) => renderToStaticMarkup(el);
const count = (out, re) => (out.match(re) ?? []).length;
const RULE = "border-b-[3px] border-ink";

/** Rules every restyled screen keeps (brief: type scale, radii, separators). */
function expectBoldBasics(out) {
  expect(out).not.toMatch(/text-\[\d+px\]/);
  expect(out).not.toMatch(/rounded-\[[^\]]+\]/);
  expect(out).not.toMatch(/rounded-(xl|md|sm)\b/);
  expect(out).not.toContain("·");
  expect(out).not.toMatch(/[–—]/);
}

/* ------------------------------------------------------------ fixtures */

const academy = {
  id: "a1",
  name: "Modern Teaching",
  description: "",
  visible: true,
  maintenance: false,
};

const overview = {
  academy,
  totals: {
    academies: 1,
    courses: 3,
    published: 2,
    draft: 1,
    archived: 0,
    materials: 15,
    enrollments: 12,
  },
  checklist: {
    items: [
      { key: "createCourse", done: true },
      { key: "addMaterial", done: false },
    ],
    done: 1,
    total: 2,
    percent: 50,
  },
  enrollmentTrend: {
    days: Array.from({ length: 30 }, (_, i) => ({
      date: `d${i}`,
      count: i % 3,
    })),
    total: 30,
    thisWeek: 4,
  },
  uniqueStudents: 6,
  newStudentsThisMonth: 3,
  revenueEstimate: 597,
  avgQuizScore: 72,
  materialsCompletionPercent: 56,
  topCourses: [],
  quizLeaders: [{ title: "Quiz A", avgScore: 68 }],
  recentEnrollments: [
    {
      id: "e1",
      enrolledAt: "2026-12-01T00:00:00Z",
      courseTitle: "Planning",
      studentName: "Sara",
    },
  ],
  recentCourses: [
    {
      id: "c1",
      title: "Lesson planning basics",
      status: "published",
      price: 0,
      materialCount: 5,
      studentCount: 6,
    },
    {
      id: "c2",
      title: "Classroom management",
      status: "draft",
      price: 199,
      materialCount: 2,
      studentCount: 0,
    },
  ],
};

const courses = [
  {
    id: "c1",
    title: "Lesson planning basics",
    status: "published",
    price: 0,
    category: "Planning",
    academyName: "Modern Teaching",
    materialCount: 5,
    studentCount: 6,
  },
  {
    id: "c2",
    title: "Classroom management",
    status: "archived",
    price: 199,
    category: "",
    academyName: "Modern Teaching",
    materialCount: 1,
    studentCount: 0,
  },
];

const enrollments = [
  {
    id: "e1",
    studentId: "s1",
    name: "Noura",
    courseId: "c1",
    courseTitle: "Lesson planning basics",
    enrolledAt: "2026-10-12T00:00:00Z",
    progressPercent: 100,
    quizzesTaken: 2,
  },
  {
    id: "e2",
    studentId: "s2",
    name: "Fahad",
    courseId: "c1",
    courseTitle: "Lesson planning basics",
    enrolledAt: "2026-11-02T00:00:00Z",
    progressPercent: 40,
    quizzesTaken: 0,
  },
];

const course = {
  id: "c1",
  title: "Lesson planning basics",
  description: "",
  category: "Planning",
  price: 0,
  status: "published",
  academy,
  materials: [
    {
      id: "m1",
      title: "Intro",
      type: "pdf",
      sizeBytes: 49000,
      url: "https://x.test/m1",
      ai: null,
    },
    {
      id: "m2",
      title: "SMART goals",
      type: "pdf",
      sizeBytes: 56000,
      url: null,
      ai: { enabled: true, status: "ready" },
    },
  ],
  quizCount: 2,
  studentCount: 6,
};

/* ----------------------------------------------------- shared pieces */

describe("shared course pieces", () => {
  it("SectionCard is a 24px card with a display h2", () => {
    const out = html(
      h(SectionCard, { title: "Details", subtitle: "Sub" }, "x"),
    );
    expect(out).toContain("rounded-3xl");
    expect(out).toMatch(/<h2 class="[^"]*font-display[^"]*text-2xl/);
    expectBoldBasics(out);
  });

  it("StatusBadge is a 14px tag; archived uses gold text, not warning text", () => {
    const pub = html(h(StatusBadge, { status: "published" }));
    const arch = html(h(StatusBadge, { status: "archived" }));
    expect(pub).toContain("text-sm");
    expect(pub).toContain("Courses.status.published");
    expect(arch).toContain("text-gold-text");
    expect(arch).not.toContain("text-warning");
    expectBoldBasics(pub + arch);
  });

  it("FormAlert keeps role=alert with 16px text on an 8px radius", () => {
    const out = html(h(FormAlert, { error: "invalid" }));
    expect(out).toContain('role="alert"');
    expect(out).toContain("Courses.errors.invalid");
    expect(out).toContain("text-base");
    expectBoldBasics(out);
  });

  it("RowActions confirm-delete is a 44px control", () => {
    const out = html(
      h(RowActions, { namespace: "Surveys", confirming: true, busy: false }),
    );
    expect(out).toContain("min-h-11");
    expectBoldBasics(out);
  });
});

/* -------------------------------------------------------------- home */

describe("InstructorOverview (57:2)", () => {
  const out = html(h(InstructorOverview, { name: "Salman", overview }));

  it("has one display h1 greeting and SectionHead sections", () => {
    expect(count(out, /<h1/g)).toBe(1);
    expect(out).toMatch(/<h1 class="[^"]*font-display/);
    expect(out).toContain("Overview.greeting(Salman)");
    expect(out).toContain(RULE);
  });

  it("shows the big stats row with the existing revenue strings", () => {
    expect(out).toContain("<dl");
    expect(out).toContain("Overview.stats.revenue");
    expect(out).toContain("Overview.stats.revenueHint");
    expect(out).toContain("72%");
    expect(out).toContain("56%");
  });

  it("counts unique students, not enrolments, and shows enrolments as the hint", () => {
    expect(out).toContain("Overview.stats.enrollmentsHint(12)");
    expect(out).toContain("Overview.academy.students(6)");
    expect(out).not.toContain("Overview.academy.students(12)");
  });

  it("lists courses as tiles with status tags and recent enrolments", () => {
    expect(out).toContain("Lesson planning basics");
    expect(out).toContain("Courses.status.draft");
    expect(out).toContain('href="/dashboard/courses/c1"');
    expect(out).toContain("Sara");
    expect(out).toContain('href="/dashboard/students"');
  });

  it("has no search, messaging, or the dead Upgrade button", () => {
    expect(out).not.toContain("Overview.academy.upgrade");
    expect(out).not.toMatch(/type="search"/);
    expectBoldBasics(out);
  });

  it("shows an empty state for recent enrolments", () => {
    const empty = html(
      h(InstructorOverview, {
        name: "",
        overview: { ...overview, recentEnrollments: [], recentCourses: [] },
      }),
    );
    expect(empty).toContain("Overview.recentEnrollments.emptyTitle");
    expect(empty).toContain("border-dashed");
  });
});

/* ----------------------------------------------------------- courses */

describe("CoursesView (58:2)", () => {
  const out = html(h(CoursesView, { academies: [academy], courses }));

  it("has one display h1 over the 3px rule and a 44px New course", () => {
    expect(count(out, /<h1/g)).toBe(1);
    expect(out).toMatch(/<h1 class="[^"]*font-display/);
    expect(out).toContain(RULE);
    expect(out).toMatch(/<a[^>]*min-h-11[^>]*href="\/dashboard\/courses\/new"/);
  });

  it("uses 44px filter pills with aria-pressed", () => {
    expect(out).toContain('aria-pressed="true"');
    expect(
      count(
        out,
        /<button[^>]*min-h-11[^>]*aria-pressed|aria-pressed[^>]*min-h-11/g,
      ),
    ).toBeGreaterThanOrEqual(4);
  });

  it("renders course rows with a tile word, status tags and a Manage link", () => {
    expect(out).toContain("Courses.status.archived");
    expect(out).toContain("Courses.list.manage");
    expect(out).toContain('href="/dashboard/courses/c1"');
    expect(out).toMatch(/<h2[^>]*>Lesson planning basics/);
    expectBoldBasics(out);
  });

  it("shows the empty card when there are no courses", () => {
    const empty = html(h(CoursesView, { academies: [academy], courses: [] }));
    expect(empty).toContain("Courses.list.emptyTitle");
    expect(empty).toContain("border-dashed");
  });
});

/* ---------------------------------------------------------- students */

describe("AcademyStudentsView (58:451)", () => {
  const data = {
    enrollments,
    courses: [{ id: "c1", title: "Lesson planning basics" }],
  };
  const out = html(
    h(AcademyStudentsView, { data, academyName: "Modern Teaching" }),
  );

  it("has one display h1, a stats row and no messaging", () => {
    expect(count(out, /<h1/g)).toBe(1);
    expect(out).toMatch(/<h1 class="[^"]*font-display/);
    expect(out).toContain("<dl");
    expect(out).not.toMatch(/message|mailto|Export/i);
  });

  it("rows have a progress bar and 44px filters", () => {
    expect(out).toContain('role="progressbar"');
    expect(out).toContain("Noura");
    expect(out).toMatch(
      /aria-pressed="true"[^>]*min-h-11|min-h-11[^>]*aria-pressed="true"/,
    );
    expectBoldBasics(out);
  });

  it("shows the empty card with no enrolments", () => {
    const empty = html(
      h(AcademyStudentsView, {
        data: { enrollments: [], courses: [] },
        academyName: "",
      }),
    );
    expect(empty).toContain("AcademyStudents.emptyTitle");
    expect(empty).toContain("border-dashed");
  });
});

/* ------------------------------------------------------- course tabs */

describe("course tabs (72:2 to 74:1305)", () => {
  // The course shell owns the page h1; a tab starts at h2.
  const tabs = {
    overview: () => html(h(CourseOverviewView, { course })),
    materials: () =>
      html(
        h(MaterialsManager, { courseId: "c1", materials: course.materials }),
      ),
    quizzes: () =>
      html(
        h(QuizzesView, {
          courseId: "c1",
          quizzes: [
            {
              id: "q1",
              title: "SMART goals quiz",
              status: "published",
              questionCount: 5,
              durationMinutes: 15,
            },
          ],
        }),
      ),
    live: () =>
      html(
        h(InstructorLiveView, {
          courseId: "c1",
          state: {
            configured: false,
            sessions: [
              {
                id: "s1",
                phase: "upcoming",
                status: "scheduled",
                title: "Plan review",
                description: "Bring your plans",
                scheduledDate: "2026-12-19T15:00:00Z",
                durationMinutes: 60,
                recording: null,
              },
            ],
          },
        }),
      ),
    survey: () =>
      html(
        h(SurveyEditor, {
          courseId: "c1",
          survey: {
            courseId: "c1",
            status: "published",
            isRequired: true,
            locked: false,
            questions: [
              { id: "sq1", type: "rating", text: "Clear?", options: [] },
              {
                id: "sq2",
                type: "multiple_choice",
                text: "Best part?",
                options: ["A", "B"],
              },
            ],
            results: { responseCount: 2, minResponses: 5, questions: null },
          },
        }),
      ),
    certificate: () =>
      html(
        h(CertificateSettings, {
          data: {
            courseId: "c1",
            academyId: "a1",
            template: {
              requireMaterials: true,
              requireSurvey: true,
              minQuizScore: 70,
              instructorName: "Dr. Salman",
              signatureUrl: null,
            },
            issued: [
              {
                id: "x1",
                studentName: "Noura",
                issueDate: "2026-10-30T00:00:00Z",
                status: "valid",
                code: "ABC123",
              },
            ],
          },
        }),
      ),
    students: () =>
      html(
        h(StudentsView, {
          materialCount: 5,
          data: {
            quizCount: 2,
            summary: { total: 1, avgProgress: 40, attemptsTotal: 3 },
            students: [
              {
                id: "s1",
                name: "Fahad",
                enrolledAt: "2026-11-02T00:00:00Z",
                quizAttempts: 2,
                avgScore: 50,
                progressPercent: 40,
              },
            ],
          },
        }),
      ),
  };

  for (const [name, render] of Object.entries(tabs)) {
    it(`${name}: no h1, an h2, and the bold type and radius rules`, () => {
      const out = render();
      expect(count(out, /<h1/g)).toBe(0);
      expect(out).toMatch(/<h2/);
      expectBoldBasics(out);
    });
  }

  it("materials: numbered rows with a 24px-plus AI switch", () => {
    const out = tabs.materials();
    expect(out).toContain('role="switch"');
    expect(out).toMatch(/role="switch"[^>]*class="[^"]*h-6/);
    expect(out).toContain("Intro");
  });

  it("quizzes: status tag and a 44px create button", () => {
    const out = tabs.quizzes();
    expect(out).toContain("Quizzes.status.published");
    // .btn-primary is min-h-11 in globals.css.
    expect(out).toMatch(/<button type="submit"[^>]*class="btn-primary"/);
  });

  it("live: warns while live sessions are not set up, with date tiles and SectionHead groups", () => {
    const out = tabs.live();
    // The fixture has configured: false, so the setup notice shows.
    expect(out).toMatch(/role="status"[^>]*>[^]*?Live\.notConfigured/);
    expect(out).toContain("Live.instructor.upcoming");
    expect(out).toContain(RULE);
    expect(out).toContain("19");
  });

  it("survey: required switch is 44px and questions are numbered", () => {
    const out = tabs.survey();
    expect(out).toMatch(
      /role="switch"[^>]*min-h-11|min-h-11[^>]*role="switch"/,
    );
    expect(out).toContain("Clear?");
  });

  it("certificate: issued list uses tags and the code stays Latin", () => {
    const out = tabs.certificate();
    expect(out).toContain("Certificates.valid");
    expect(out).toMatch(/dir="ltr"[^>]*>ABC123/);
  });

  it("students: progress bars and an empty card", () => {
    expect(tabs.students()).toContain('role="progressbar"');
    const empty = html(
      h(StudentsView, {
        materialCount: 0,
        data: {
          quizCount: 0,
          summary: { total: 0, avgProgress: 0, attemptsTotal: 0 },
          students: [],
        },
      }),
    );
    expect(empty).toContain("CourseStudents.emptyTitle");
    expect(empty).toContain("border-dashed");
  });
});

/* -------------------------------------------------------------- i18n */

describe("phase 5 i18n keys", () => {
  it("new keys exist in both languages", () => {
    for (const m of [en, ar]) {
      expect(m.Overview.allCourses).toBeTruthy();
      expect(m.Overview.allStudents).toBeTruthy();
      expect(m.Courses.list.manage).toBeTruthy();
    }
    expect(ar.Overview.allCourses).not.toBe(en.Overview.allCourses);
  });

  it("orphaned keys are gone from both files", () => {
    for (const m of [en, ar]) {
      expect(m.Overview.academy.upgrade).toBeUndefined();
      expect(m.Overview.courseStatus).toBeUndefined();
    }
  });
});

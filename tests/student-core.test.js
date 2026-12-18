import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Phase 6 (student core): home, My learning, the course page, quizzes,
// certificates, Explore and the course details page.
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
vi.mock("@/components/dashboard/student-shell", () => ({
  useBarColor: () => null,
}));
const noop = async () => ({});
vi.mock("@/app/dashboard/explore/actions", () => ({
  leaveAction: noop,
  materialCompletionAction: noop,
}));
vi.mock("@/app/dashboard/explore/[courseId]/quizzes/actions", () => ({
  startQuizAction: noop,
  submitQuizAction: noop,
  requestFeedbackAction: noop,
}));
vi.mock("@/components/learning/quiz-feedback", () => ({
  AiFeedback: () => null,
  QuestionNote: () => null,
}));
vi.mock("@/components/learning/presentation-viewer", () => ({
  PresentationViewer: () => null,
}));

const { StudentOverview } =
  await import("@/components/dashboard/student-overview");
const { LearningView } = await import("@/app/dashboard/learning/learning-view");
const { CourseContentView } =
  await import("@/app/dashboard/learning/[courseId]/course-content-view");
const { StudentQuizView, QuizTimer, QuestionJump, timerStage } =
  await import("@/app/dashboard/explore/[courseId]/quizzes/[quizId]/student-quiz-view");
const { MyCertificatesView } =
  await import("@/app/dashboard/certificates/my-certificates-view");
const { ExploreView } = await import("@/app/dashboard/explore/explore-view");
const { StudentCourseView, QuizzesSection } =
  await import("@/app/dashboard/explore/[courseId]/student-course-view");
const { CompletionToggle } =
  await import("@/components/learning/completion-toggle");

import en from "@/lib/i18n/messages/en.json";
import ar from "@/lib/i18n/messages/ar.json";

const html = (el) => renderToStaticMarkup(el);
const count = (out, re) => (out.match(re) ?? []).length;
const RULE = "border-b-[3px] border-ink";
const EDGE = "M0 0V14H6V21H12V28H24V21H30V14H36V0Z";

/** Rules every restyled screen keeps (brief: type scale, radii, separators). */
function expectBoldBasics(out) {
  expect(out).not.toMatch(/text-\[\d+px\]/);
  expect(out).not.toMatch(/rounded-\[[^\]]+\]/);
  expect(out).not.toMatch(/rounded-(xl|md|sm)\b/);
  expect(out).not.toContain("·");
  expect(out).not.toMatch(/[–—]/);
}

/** An <a> to `href` that is a 44px target, whatever the attribute order. */
function expect44Link(out, href) {
  const tags = out.match(/<a [^>]*>/g) ?? [];
  expect(
    tags.some(
      (tag) => tag.includes(`href="${href}"`) && tag.includes("min-h-11"),
    ),
  ).toBe(true);
}

/** One h1, set in the display face, inside a green band with the stepped edge. */
function expectBand(out) {
  expect(count(out, /<h1/g)).toBe(1);
  expect(out).toMatch(/<h1 [^>]*class="[^"]*font-display/);
  expect(out).toContain('data-surface="green"');
  expect(out).toContain(EDGE);
}

/* ------------------------------------------------------------ fixtures */

const courses = [
  {
    id: "c1",
    title: "Lesson planning basics",
    category: "Planning",
    archived: false,
    academyName: "Modern Teaching",
    enrolledAt: "2026-12-01T00:00:00Z",
    progressPercent: 40,
    materialsTotal: 5,
    materialsDone: 2,
    completed: false,
  },
  {
    id: "c2",
    title: "Assessment for learning",
    category: "",
    archived: false,
    academyName: "Modern Teaching",
    enrolledAt: "2026-11-01T00:00:00Z",
    progressPercent: 0,
    materialsTotal: 3,
    materialsDone: 0,
    completed: false,
  },
  {
    id: "c3",
    title: "Classroom management",
    category: "Management",
    archived: true,
    academyName: "Modern Teaching",
    enrolledAt: "2026-10-01T00:00:00Z",
    progressPercent: 100,
    materialsTotal: 2,
    materialsDone: 2,
    completed: true,
  },
];

const dashboard = {
  academy: null,
  stats: {
    enrolled: 3,
    completed: 1,
    inProgress: 2,
    certificates: 1,
    avgQuizScore: 72,
  },
  courses,
  todo: [
    {
      kind: "quiz_retry",
      courseId: "c1",
      courseTitle: "Lesson planning basics",
      quizId: "q1",
      quizTitle: "Unit 1",
      bestScore: 55,
      minScore: 70,
    },
  ],
  certificates: [
    {
      code: "ABC123",
      courseTitle: "Classroom management",
      academyName: "Modern Teaching",
      issueDate: "2026-12-01T00:00:00Z",
      status: "valid",
    },
  ],
};

const emptyDashboard = {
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
};

const materials = [
  {
    id: "m1",
    title: "Intro",
    type: "pdf",
    sizeBytes: 49000,
    url: "https://x.test/m1.pdf",
    mimeType: "application/pdf",
    fileName: "m1.pdf",
    completed: true,
  },
  {
    id: "m2",
    title: "SMART goals",
    type: "pdf",
    sizeBytes: 56000,
    url: null,
    mimeType: "application/pdf",
    fileName: "m2.pdf",
    completed: false,
  },
];

const enrolledCourse = {
  id: "c1",
  title: "Lesson planning basics",
  description: "Plan a lesson step by step.",
  category: "Planning",
  price: 0,
  status: "published",
  isOwner: false,
  isEnrolled: true,
  academy: { id: "a1", name: "Modern Teaching", maintenance: false },
  materials,
  progress: { percent: 50, completedCount: 1, totalCount: 2 },
  blockReason: null,
};

const quiz = {
  id: "q1",
  courseId: "c1",
  title: "Unit 1",
  durationMinutes: 10,
  questionCount: 3,
  serverNow: null,
  openAttempt: null,
  attempts: [{ id: "t1", score: 80, submittedAt: "2026-12-01T00:00:00Z" }],
};

const result = {
  id: "t1",
  quizId: "q1",
  score: 50,
  submittedAt: "2026-12-01T00:00:00Z",
  correctCount: 1,
  total: 2,
  feedbackStatus: null,
  feedback: null,
  items: [
    {
      questionId: "x1",
      text: "What is M in SMART?",
      type: "mcq",
      options: [],
      answer: "Measurable",
      correctAnswer: "Measurable",
      isCorrect: true,
    },
    {
      questionId: "x2",
      text: "Highest Bloom level?",
      type: "mcq",
      options: [],
      answer: "Apply",
      correctAnswer: "Create",
      isCorrect: false,
    },
  ],
};

const catalog = [
  {
    id: "c1",
    title: "Lesson planning basics",
    description: "Plan a lesson.",
    category: "Planning",
    price: 0,
    academyName: "Modern Teaching",
    maintenance: false,
    isOwner: false,
    isEnrolled: true,
  },
  {
    id: "c2",
    title: "Classroom management",
    description: "",
    category: "",
    price: 199,
    academyName: "Modern Teaching",
    maintenance: false,
    isOwner: false,
    isEnrolled: false,
  },
];

/* -------------------------------------------------------------- home */

describe("StudentOverview (60:2)", () => {
  const out = html(
    h(StudentOverview, { name: "Salman", photoUrl: null, dashboard }),
  );

  it("opens with a green band, one display h1 greeting and the stepped edge", () => {
    expectBand(out);
    expect(out).toContain("StudentHome.greeting(Salman)");
  });

  it("focuses the next course with a 44px continue button", () => {
    expect(out).toContain("Lesson planning basics");
    expect44Link(out, "/dashboard/learning/c1");
    expect(out).toContain('role="progressbar"');
  });

  it("uses SectionHead sections, the stats row and the to-do list", () => {
    expect(out).toContain(RULE);
    expect(out).toContain("<dl");
    expect(out).toContain("StudentHome.todo.title");
    expect(out).toContain('href="/dashboard/explore/c1/quizzes/q1"');
    expect(out).toContain("ABC123");
  });

  it("keeps the type scale and separators", () => {
    expectBoldBasics(out);
  });

  it("shows an empty state with a way to explore", () => {
    const empty = html(
      h(StudentOverview, {
        name: "",
        photoUrl: null,
        dashboard: emptyDashboard,
      }),
    );
    expectBand(empty);
    expect(empty).toContain("StudentHome.empty.title");
    expect(empty).toContain("border-dashed");
    expect44Link(empty, "/dashboard/explore");
    expectBoldBasics(empty);
  });
});

/* ---------------------------------------------------------- learning */

describe("LearningView (60:2, full list)", () => {
  const profile = {
    name: "Salman",
    photoUrl: null,
    memberSince: "2026-01-01T00:00:00Z",
  };
  const out = html(
    h(LearningView, {
      profile,
      dashboard: { ...dashboard, academy: { name: "Modern Teaching" } },
    }),
  );

  it("has a green band with the one h1", () => {
    expectBand(out);
  });

  it("lists every course as a tile with status tags and progress", () => {
    for (const c of courses) expect(out).toContain(c.title);
    expect(out).toContain("Learning.learning.completedBadge");
    expect(out).toContain("Learning.badges.archived");
    expect(out).not.toContain("text-warning");
    expect(count(out, /role="progressbar"/g)).toBeGreaterThanOrEqual(3);
  });

  it("uses filter pills that are 44px toggles", () => {
    expect(out).toMatch(/aria-pressed="true"[^>]*min-h-11/);
    expect(out).toContain(RULE);
  });

  it("joins the academy and member-since line with a hyphen", () => {
    expect(out).toContain("Modern Teaching - Learning.learning.memberSince");
    expectBoldBasics(out);
  });

  it("shows an empty state", () => {
    const empty = html(h(LearningView, { profile, dashboard: emptyDashboard }));
    expect(empty).toContain("Learning.learning.emptyTitle");
    expect(empty).toContain("border-dashed");
    expectBoldBasics(empty);
  });
});

/* ------------------------------------------------------- course view */

describe("CourseContentView (60:263)", () => {
  const out = html(
    h(CourseContentView, { course: enrolledCourse, initialMaterialId: null }),
  );

  it("does not nest a second <main> in the shell's main", () => {
    expect(out).not.toContain("<main");
  });

  it("numbers lessons and marks the current one", () => {
    expect(out).toContain('aria-current="true"');
    expect(out).toContain("SMART goals");
    expect(out).toMatch(/PDF|Courses\.materials\.types\.pdf/);
  });

  it("has a display h2 for the open lesson and 44px controls", () => {
    expect(out).toMatch(/<h2 [^>]*class="[^"]*font-display/);
    expect(out).toContain("min-h-11");
    expectBoldBasics(out);
  });

  it("CompletionToggle is a 44px pill", () => {
    const t = html(
      h(CompletionToggle, { courseId: "c1", material: materials[1] }),
    );
    expect(t).toContain("min-h-11");
    expect(t).toContain("rounded-full");
    expectBoldBasics(t);
  });
});

/* -------------------------------------------------------------- quiz */

describe("StudentQuizView (66:2 / 66:261)", () => {
  it("intro: green band with one h1 and a 44px start button", () => {
    const first = html(
      h(StudentQuizView, { quiz: { ...quiz, attempts: [] }, result: null }),
    );
    expectBand(first);
    expect(first).toContain("StudentQuizzes.start");
    expect(first).toMatch(/<button type="submit" class="[^"]*min-h-11/);

    const again = html(h(StudentQuizView, { quiz, result: null }));
    expect(again).toContain("StudentQuizzes.retake");
    expect(again).toContain("80%");
    expect(again).toContain(RULE);
    expectBoldBasics(first + again);
  });

  it("results: big score, answers list with text and icons, not colour alone", () => {
    const out = html(h(StudentQuizView, { quiz, result }));
    expectBand(out);
    expect(out).toContain("50%");
    expect(out).toContain("StudentQuizzes.answersTitle");
    expect(out).toContain("StudentQuizzes.correct");
    expect(out).toContain("StudentQuizzes.incorrect");
    expect(out).toContain(RULE);
    expectBoldBasics(out);
  });

  it("timer stage only changes at 5 minutes, 1 minute and the end (M9)", () => {
    expect(timerStage(null)).toBe(null);
    expect(timerStage(10 * 60_000)).toBe(null);
    expect(timerStage(5 * 60_000)).toBe("five");
    expect(timerStage(4 * 60_000 + 30_000)).toBe("five");
    expect(timerStage(60_000)).toBe("one");
    expect(timerStage(1_000)).toBe("one");
    expect(timerStage(0)).toBe("end");
  });

  it("timer: no live ticking, a polite region for the warnings, an almost-up look", () => {
    const calm = html(h(QuizTimer, { remaining: 8 * 60_000 }));
    expect(calm).toContain('role="timer"');
    expect(calm).not.toMatch(/role="timer"[^>]*aria-live/);
    expect(calm).toContain('aria-live="polite"');
    expect(calm).toContain("08:00");
    expect(calm).not.toContain("StudentQuizzes.timeWarning");

    const almost = html(h(QuizTimer, { remaining: 4 * 60_000 }));
    expect(almost).toContain('data-stage="five"');
    expect(almost).toContain("bg-warning");
    expect(almost).toContain("StudentQuizzes.timeWarningFive");

    const last = html(h(QuizTimer, { remaining: 30_000 }));
    expect(last).toContain('data-stage="one"');
    expect(last).toContain("bg-danger");
    expect(last).toContain("StudentQuizzes.timeWarningOne");
    expectBoldBasics(calm + almost + last);
  });

  it("jump circles: 44px, one current marker, answered shown with an icon and text", () => {
    const out = html(
      h(QuestionJump, {
        questions: [{ id: "a" }, { id: "b" }, { id: "c" }],
        answers: { a: "x" },
        index: 1,
        onJump() {},
      }),
    );
    expect(count(out, /aria-current="step"/g)).toBe(1);
    expect(count(out, /h-11 w-11/g)).toBe(3);
    expect(out).toContain("StudentQuizzes.goToAnswered(1)");
    expect(out).toContain("StudentQuizzes.goTo(3)");
    expect(count(out, /<svg/g)).toBe(1);
    expect(out).not.toContain("flag");
    expectBoldBasics(out);
  });
});

/* ------------------------------------------------------ certificates */

describe("MyCertificatesView (69:658)", () => {
  it("empty: band, one h1 and an empty card with a 44px action", () => {
    const out = html(h(MyCertificatesView, { certificates: [] }));
    expectBand(out);
    expect(out).toContain("StudentCertificates.emptyTitle");
    expect(out).toContain("border-dashed");
    expect44Link(out, "/dashboard/learning");
    expectBoldBasics(out);
  });

  it("list: certificate cards with a revoked tag and Latin codes", () => {
    const out = html(
      h(MyCertificatesView, {
        certificates: [
          {
            id: "1",
            code: "ABC123",
            courseTitle: "Planning",
            academyName: "Modern Teaching",
            issueDate: "2026-12-01T00:00:00Z",
            status: "valid",
          },
          {
            id: "2",
            code: "XYZ789",
            courseTitle: "Management",
            academyName: "Modern Teaching",
            issueDate: "2026-12-01T00:00:00Z",
            status: "revoked",
          },
        ],
      }),
    );
    expectBand(out);
    expect(out).toContain("StudentCertificates.revoked");
    expect(out).toMatch(/dir="ltr"[^>]*>ABC123/);
    expect44Link(out, "/certificates/ABC123");
    expectBoldBasics(out);
  });
});

/* ----------------------------------------------------------- explore */

describe("ExploreView (69:2)", () => {
  const out = html(h(ExploreView, { courses: catalog, query: "" }));

  it("has a band with one h1 and a 44px search", () => {
    expectBand(out);
    expect(out).toMatch(
      /type="search"[^>]*min-h-11|class="[^"]*input[^"]*"[^>]*type="search"/,
    );
  });

  it("shows course tiles with the joined tag and prices", () => {
    expect(out).toContain("Learning.badges.enrolled");
    expect(out).toContain('href="/dashboard/learning/c1"');
    expect(out).toContain('href="/dashboard/explore/c2"');
    expect(out).toContain("Courses.list.free");
    expectBoldBasics(out);
  });

  it("shows an empty state for a search with no results", () => {
    const empty = html(h(ExploreView, { courses: [], query: "zzz" }));
    expect(empty).toContain("Learning.explore.noResults(zzz)");
    expect(empty).toContain("border-dashed");
    expectBoldBasics(empty);
  });
});

/* ---------------------------------------------------- course details */

describe("StudentCourseView (69:301)", () => {
  const visitor = {
    ...enrolledCourse,
    isEnrolled: false,
    progress: null,
    materials: [],
  };

  it("free course: band with one h1 and a 44px join link", () => {
    const out = html(h(StudentCourseView, { course: visitor }));
    expectBand(out);
    expect44Link(out, "/dashboard/explore/c1/enroll");
    expect(out).toContain("Learning.course.materialsLocked");
    expect(out).toContain(RULE);
    expectBoldBasics(out);
  });

  it("paid course: shows the price and the paid copy, no join or buy button", () => {
    const out = html(
      h(StudentCourseView, {
        course: { ...visitor, price: 199, blockReason: "paid" },
      }),
    );
    expect(out).toContain("199");
    expect(out).toContain("Learning.course.paidSoon");
    expect(out).not.toContain("Learning.course.enroll");
    expect(out).not.toContain("/enroll");
    expect(out).not.toMatch(/\bBuy\b/);
    expectBoldBasics(out);
  });

  it("paid course on the academy page: no join link either", () => {
    const out = html(
      h(StudentCourseView, {
        course: { ...visitor, price: 199, blockReason: "paid" },
        joinHref: "/join",
      }),
    );
    expect(out).not.toContain('href="/join"');
    expect(out).toContain("Learning.course.paidSoon");
  });

  it("enrolled: numbered lessons, quizzes, survey and certificate cards", () => {
    const out = html(
      h(StudentCourseView, {
        course: enrolledCourse,
        quizzes: [
          {
            id: "q1",
            title: "Unit 1",
            questionCount: 3,
            durationMinutes: 10,
            bestScore: 80,
          },
        ],
        survey: { completed: false, submittedAt: null, isRequired: true },
        certificate: {
          enabled: true,
          certificate: null,
          criteria: {
            materials: { required: true, met: false },
            quizzes: {
              minScore: 70,
              met: false,
              items: [
                { title: "Unit 1", bestScore: 80 },
                { title: "Unit 2", bestScore: null },
              ],
            },
            survey: { required: true, exists: true, met: false },
          },
        },
      }),
    );
    expectBand(out);
    expect(out).toContain("SMART goals");
    expect(out).toContain("StudentQuizzes.best(80)");
    expect(out).toContain("StudentSurvey.required");
    expect(out).toContain("StudentCertificates.cardTitle");
    expect(out).toContain("Learning.course.leave");
    expectBoldBasics(out);
  });

  it("QuizzesSection has a SectionHead and an empty state", () => {
    const empty = html(h(QuizzesSection, { courseId: "c1", quizzes: [] }));
    expect(empty).toContain(RULE);
    expect(empty).toContain("StudentQuizzes.empty");
    expectBoldBasics(empty);
  });
});

/* -------------------------------------------------------------- i18n */

describe("messages", () => {
  const keys = [
    "StudentQuizzes.answersTitle",
    "StudentQuizzes.goToAnswered",
    "StudentQuizzes.timeWarningFive",
    "StudentQuizzes.timeWarningOne",
  ];
  const get = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);

  it("has every new key in both languages", () => {
    for (const k of keys) {
      expect(typeof get(en, k)).toBe("string");
      expect(typeof get(ar, k)).toBe("string");
      expect(get(ar, k)).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("uses no middle dot in the strings these pages show", () => {
    expect(en.StudentHome.todo.quizRetryDetail).not.toContain("·");
    expect(ar.StudentHome.todo.quizRetryDetail).not.toContain("·");
  });
});

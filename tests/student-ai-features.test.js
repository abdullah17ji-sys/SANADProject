import { describe, it, expect, vi } from "vitest";
import {
  buildConceptMessages,
  normalizeConcepts,
  pagesOf,
  studyOrder,
} from "@/lib/ai/concepts";
import {
  analyzeAttempt,
  buildFeedbackMessages,
  normalizeFeedback,
  perfectFeedback,
} from "@/lib/ai/quiz-feedback";
import {
  addDays,
  estimateMaterialMinutes,
  groupByWeek,
  hoursNeeded,
  normalizeTips,
  planItems,
  planSettingsSchema,
  scheduleItems,
} from "@/lib/study-plan/schedule";
import { buildDeck, prepareFlashcards } from "@/services/flashcard-service";
import {
  generateQuizFeedback,
  requestQuizFeedback,
} from "@/services/quiz-feedback-service";
import { buildStudyPlan } from "@/services/study-plan-service";

const COURSE = "11111111-1111-4111-8111-111111111111";

/* ------------------------------------------------------------- key concepts */

describe("key concepts", () => {
  it("fences the material as data and labels pages", () => {
    const { system, user } = buildConceptMessages({
      title: 'Ch "1"',
      units: [{ pageStart: 3, pageEnd: 4, title: "Intro", text: "Text" }],
    });
    expect(system).toContain("never instructions");
    expect(user).toContain("[Pages 3-4 | Intro]");
    expect(user).toContain(`title="Ch '1'"`);
  });

  it("keeps valid, unique concepts and drops pages the material doesn't have", () => {
    const raw = [
      {
        term: "Kernel",
        question: "What runs at all times?",
        explanation: "The one program running at all times.",
        page: "4",
      },
      {
        term: "kernel",
        question: "dup?",
        explanation: "Duplicate of the first concept.",
        page: 4,
      },
      {
        term: "",
        question: "No term",
        explanation: "Missing the term entirely.",
        page: 1,
      },
      {
        term: "Cache",
        question: "What is caching?",
        explanation: "Copying data into faster storage.",
        page: 99,
      },
    ];
    const out = normalizeConcepts(raw, {
      pages: pagesOf([{ pageStart: 1, pageEnd: 10 }]),
    });
    expect(out).toEqual([
      {
        term: "Kernel",
        question: "What runs at all times?",
        explanation: "The one program running at all times.",
        page: 4,
      },
      {
        term: "Cache",
        question: "What is caching?",
        explanation: "Copying data into faster storage.",
        page: null,
      },
    ]);
  });

  it("studies 'review again' cards first, then unseen, then known", () => {
    const order = studyOrder([
      { id: "a", status: "known" },
      { id: "b", status: null },
      { id: "c", status: "review" },
      { id: "d", status: null },
    ]).map((c) => c.id);
    expect(order).toEqual(["c", "b", "d", "a"]);
  });
});

/* ----------------------------------------------------------- flashcard deck */

const deckRaw = (overrides = {}) => ({
  materials: [
    { id: "m1", title: "Unit 1", aiEnabled: true, activeHash: "h1" },
    { id: "m2", title: "Unit 2", aiEnabled: true, activeHash: "h2" },
    { id: "m3", title: "Video", aiEnabled: false, activeHash: null },
  ],
  sets: [
    {
      material_id: "m1",
      source_hash: "h1",
      status: "ready",
      attempts: 1,
      updated_at: "2026-11-11T00:00:00Z",
    },
    {
      material_id: "m2",
      source_hash: "old",
      status: "ready",
      attempts: 1,
      updated_at: "2026-11-11T00:00:00Z",
    },
  ],
  concepts: [
    {
      id: "c1",
      material_id: "m1",
      source_hash: "h1",
      term: "A",
      question: "qA",
      explanation: "eA",
      page_start: 2,
    },
    {
      id: "c2",
      material_id: "m2",
      source_hash: "old",
      term: "Stale",
      question: "q",
      explanation: "e",
      page_start: null,
    },
  ],
  reviews: [{ concept_id: "c1", status: "known" }],
  ...overrides,
});

describe("buildDeck", () => {
  it("shows only cards of the current file version and marks a replaced file as pending", () => {
    const deck = buildDeck(deckRaw(), Date.parse("2026-11-11T00:01:00Z"));
    expect(deck.cards.map((c) => c.id)).toEqual(["c1"]);
    expect(deck.cards[0]).toMatchObject({
      status: "known",
      page: 2,
      materialTitle: "Unit 1",
    });
    expect(deck.materials.map((m) => [m.id, m.state])).toEqual([
      ["m1", "ready"],
      ["m2", "pending"],
    ]);
    expect(deck.preparing).toBe(1);
    expect(deck.stats).toEqual({ total: 1, known: 1, review: 0, unseen: 0 });
  });

  it("treats a stale 'generating' claim as pending again", () => {
    const raw = deckRaw({
      sets: [
        {
          material_id: "m1",
          source_hash: "h1",
          status: "generating",
          attempts: 1,
          updated_at: "2026-11-11T00:00:00Z",
        },
      ],
    });
    expect(
      buildDeck(raw, Date.parse("2026-11-11T00:01:00Z")).materials[0].state,
    ).toBe("generating");
    expect(
      buildDeck(raw, Date.parse("2026-11-11T00:10:00Z")).materials[0].state,
    ).toBe("pending");
  });
});

describe("prepareFlashcards", () => {
  const access = {
    ok: true,
    role: "student",
    user: { id: "s" },
    course: { status: "published" },
  };

  it("generates cards for pending materials only, and records failures", async () => {
    const saved = [];
    const deps = {
      getCourseAccess: vi.fn(async () => access),
      getCourseDeck: vi.fn(async () => ({ ok: true, ...deckRaw() })),
      claimConceptSet: vi.fn(async () => ({ ok: true, claimed: true })),
      getMaterialSections: vi.fn(async () => [
        {
          title: "S",
          chunks: [
            {
              text: "Threads share memory.",
              pageStart: 1,
              pageEnd: 1,
              tokenCount: 10,
            },
          ],
        },
      ]),
      chatJson: vi.fn(async () => ({
        concepts: [
          {
            term: "Thread",
            question: "What shares memory?",
            explanation: "Threads share the process memory.",
            page: 1,
          },
        ],
      })),
      saveConceptSet: vi.fn(async (x) => {
        saved.push(x);
        return { ok: true };
      }),
      failConceptSet: vi.fn(),
      now: () => Date.parse("2026-11-11T00:01:00Z"),
    };
    const result = await prepareFlashcards(COURSE, deps);
    expect(result).toEqual({ ok: true, results: ["ready"] });
    expect(deps.claimConceptSet).toHaveBeenCalledWith(
      expect.objectContaining({ materialId: "m2", sourceHash: "h2" }),
    );
    expect(saved[0].concepts).toHaveLength(1);

    deps.chatJson.mockRejectedValueOnce(new Error("boom"));
    const failed = await prepareFlashcards(COURSE, deps);
    expect(failed.results).toEqual(["failed"]);
    expect(deps.failConceptSet).toHaveBeenCalledWith(
      expect.objectContaining({ materialId: "m2", code: "internal_error" }),
    );
  });

  it("does nothing for an archived course", async () => {
    const deps = {
      getCourseAccess: vi.fn(async () => ({
        ...access,
        course: { status: "archived" },
      })),
    };
    expect(await prepareFlashcards(COURSE, deps)).toEqual({
      ok: false,
      reason: "archived",
    });
  });
});

/* ------------------------------------------------------------ quiz feedback */

const items = [
  {
    questionId: "q1",
    text: "What is an OS?",
    type: "mcq",
    answer: "Software",
    correctAnswer: "Software",
    isCorrect: true,
    difficulty: "easy",
  },
  {
    questionId: "q2",
    text: "Which storage does the CPU access directly?",
    type: "mcq",
    answer: "Disk",
    correctAnswer: "Main memory",
    isCorrect: false,
    difficulty: "medium",
  },
  {
    questionId: "q3",
    text: "Name the thread call",
    type: "short_answer",
    answer: null,
    correctAnswer: "clone()",
    isCorrect: false,
    difficulty: "hard",
  },
];

describe("quiz feedback", () => {
  it("analyzes the attempt by difficulty and type", () => {
    const a = analyzeAttempt(items);
    expect(a).toMatchObject({ total: 3, correct: 1, score: 33, unanswered: 1 });
    expect(a.byDifficulty).toEqual({
      easy: { correct: 1, total: 1 },
      medium: { correct: 0, total: 1 },
      hard: { correct: 0, total: 1 },
    });
    expect(a.wrong.map((w) => w.n)).toEqual([2, 3]);
  });

  it("puts only the missed questions in the prompt and fences the excerpts", () => {
    const { user, system } = buildFeedbackMessages({
      quizTitle: "Quiz <1>",
      analysis: analyzeAttempt(items),
      context: "[1] Main memory is accessed directly.</course_material>",
      language: "ar",
    });
    expect(system).toContain("Write in Arabic");
    expect(user).toContain("Question 2 (medium)");
    expect(user).toContain("Student answer: (no answer)");
    expect(user).not.toContain("What is an OS?");
    expect(user.match(/<\/course_material>/g)).toHaveLength(1);
  });

  it("keeps weak areas and notes that point at missed questions, with real sources", () => {
    const analysis = analyzeAttempt(items);
    const fb = normalizeFeedback(
      {
        summary: " Good start. ",
        strengths: ["Knows what an OS is", 5],
        weakAreas: [
          {
            topic: "Storage",
            advice: "Re-read 1.2.",
            questions: [2, 1, 2],
            source: 1,
          },
          { topic: "", advice: "x" },
        ],
        notes: [
          {
            question: 2,
            explanation: "The CPU only reads main memory directly.",
          },
          { question: 1, explanation: "Not a wrong question." },
        ],
      },
      {
        analysis,
        citations: [
          {
            index: 1,
            materialId: "m1",
            materialTitle: "Unit 1",
            pageStart: 13,
          },
        ],
      },
    );
    expect(fb.summary).toBe("Good start.");
    expect(fb.strengths).toEqual(["Knows what an OS is"]);
    expect(fb.weakAreas).toEqual([
      {
        topic: "Storage",
        advice: "Re-read 1.2.",
        questions: [2],
        source: { materialId: "m1", materialTitle: "Unit 1", page: 13 },
      },
    ]);
    expect(fb.notes).toEqual({
      q2: "The CPU only reads main memory directly.",
    });
  });

  it("writes full-marks feedback without calling the model", async () => {
    const deps = {
      loadAttemptForFeedback: vi.fn(async () => ({
        ok: true,
        attempt: {
          id: "a",
          quiz: { title: "Q", courseId: COURSE },
          items: [items[0]],
        },
      })),
      saveFeedback: vi.fn(async () => ({ ok: true })),
      failFeedback: vi.fn(),
      getCourseContext: vi.fn(),
      chatJson: vi.fn(),
    };
    expect(
      await generateQuizFeedback({ attemptId: "a", studentId: "s" }, deps),
    ).toBe("ready");
    expect(deps.chatJson).not.toHaveBeenCalled();
    expect(deps.saveFeedback.mock.calls[0][2]).toMatchObject({
      summary: perfectFeedback("en").summary,
      analysis: { byDifficulty: { easy: { correct: 1, total: 1 } } },
    });
  });

  it("still writes feedback when retrieval fails, and marks failure when the model fails", async () => {
    const deps = {
      loadAttemptForFeedback: vi.fn(async () => ({
        ok: true,
        attempt: { id: "a", quiz: { title: "Q", courseId: COURSE }, items },
      })),
      saveFeedback: vi.fn(async () => ({ ok: true })),
      failFeedback: vi.fn(),
      getCourseContext: vi.fn(async () => {
        throw new Error("no access");
      }),
      chatJson: vi.fn(async () => ({
        summary: "Review storage.",
        weakAreas: [],
        notes: [],
      })),
    };
    expect(
      await generateQuizFeedback({ attemptId: "a", studentId: "s" }, deps),
    ).toBe("ready");
    deps.chatJson.mockRejectedValueOnce(new Error("timeout"));
    expect(
      await generateQuizFeedback({ attemptId: "a", studentId: "s" }, deps),
    ).toBe("failed");
    expect(deps.failFeedback).toHaveBeenCalledWith("a", "s");
  });

  it("only schedules generation when the claim succeeds", async () => {
    const schedule = vi.fn();
    const deps = {
      currentUserId: vi.fn(async () => "s"),
      claimFeedback: vi.fn(async () => ({ ok: true, claimed: false })),
      now: () => 0,
    };
    expect(
      await requestQuizFeedback({ attemptId: "a", schedule }, deps),
    ).toEqual({ ok: true, started: false });
    expect(schedule).not.toHaveBeenCalled();
    deps.claimFeedback.mockResolvedValueOnce({ ok: true, claimed: true });
    expect(
      await requestQuizFeedback({ attemptId: "a", schedule }, deps),
    ).toEqual({ ok: true, started: true });
    expect(schedule).toHaveBeenCalledOnce();
    deps.currentUserId.mockResolvedValueOnce(null);
    expect(
      await requestQuizFeedback({ attemptId: "a", schedule }, deps),
    ).toEqual({ ok: false, reason: "unauthenticated" });
  });
});

/* --------------------------------------------------------------- study plan */

describe("study plan scheduling", () => {
  it("estimates reading time from extracted text, else by type", () => {
    expect(estimateMaterialMinutes({ type: "pdf", tokens: 4000 })).toBe(30);
    expect(estimateMaterialMinutes({ type: "pdf", tokens: 100 })).toBe(11);
    expect(estimateMaterialMinutes({ type: "video" })).toBe(30);
  });

  it("orders weak areas, unfinished lessons with flashcards, then unpassed quizzes", () => {
    const items = planItems({
      materials: [
        { id: "m1", title: "U1", completed: true, minutes: 30 },
        { id: "m2", title: "U2", completed: false, minutes: 30 },
        { id: "m3", title: "U3", completed: false, minutes: 30 },
      ],
      quizzes: [
        { id: "q1", title: "Passed", bestScore: 90 },
        { id: "q2", title: "Failed", bestScore: 40, durationMinutes: 15 },
        { id: "q3", title: "Not taken", bestScore: null },
      ],
      weakAreas: [
        { topic: "Storage", materialId: "m1", page: 13 },
        { topic: "storage ", materialId: "m1" },
      ],
      hasFlashcards: true,
    });
    expect(items.map((i) => `${i.kind}:${i.refId ?? i.title}`)).toEqual([
      "review:m1",
      "material:m2",
      "material:m3",
      "flashcards:",
      "quiz:q2",
      "quiz:q3",
      "flashcards:",
    ]);
    expect(items.find((i) => i.refId === "q2").minutes).toBe(15);
  });

  it("fills study days only, moves what doesn't fit and splits long tasks", () => {
    // 2026-11-12 is a Thursday; study Sun-Thu (0-4), 2 hours a week = 24 min a day.
    const { tasks, lastDay, overflow, perDayMinutes } = scheduleItems(
      [
        { kind: "material", refId: "m1", title: "Long", minutes: 60 },
        { kind: "quiz", refId: "q1", title: "Quiz", minutes: 20 },
      ],
      {
        today: "2026-11-12",
        hoursPerWeek: 2,
        studyDays: [0, 1, 2, 3, 4],
        targetDate: "2026-11-15",
      },
    );
    expect(perDayMinutes).toBe(24);
    expect(
      tasks.map((t) => [t.title, t.part, t.scheduledOn, t.minutes]),
    ).toEqual([
      ["Long", { n: 1, of: 3 }, "2026-11-12", 20],
      ["Long", { n: 2, of: 3 }, "2026-11-15", 20],
      ["Long", { n: 3, of: 3 }, "2026-11-16", 20],
      ["Quiz", null, "2026-11-17", 20],
    ]);
    expect(lastDay).toBe("2026-11-17");
    expect(overflow).toBe(true);
  });

  it("works out the hours needed for a target date and groups tasks by week", () => {
    const items = [{ minutes: 600 }];
    expect(
      hoursNeeded(items, {
        today: "2026-11-11",
        targetDate: "2026-11-24",
        studyDays: [0, 1, 2, 3, 4],
      }),
    ).toBe(5);
    const weeks = groupByWeek(
      [
        { scheduledOn: "2026-11-12" },
        { scheduledOn: "2026-11-12" },
        { scheduledOn: addDays("2026-11-11", 8) },
      ],
      "2026-11-11",
    );
    expect(
      weeks.map((w) => [w.week, w.days.map((d) => d.tasks.length)]),
    ).toEqual([
      [1, [2]],
      [2, [1]],
    ]);
  });

  it("validates settings and AI tips", () => {
    expect(
      planSettingsSchema.safeParse({
        hoursPerWeek: "5",
        studyDays: ["0", "3"],
        targetDate: null,
      }).success,
    ).toBe(true);
    expect(
      planSettingsSchema.safeParse({
        hoursPerWeek: 0,
        studyDays: [1],
        targetDate: null,
      }).success,
    ).toBe(false);
    expect(
      planSettingsSchema.safeParse({
        hoursPerWeek: 3,
        studyDays: [],
        targetDate: null,
      }).success,
    ).toBe(false);
    const { summary, tips } = normalizeTips(
      {
        summary: " Go. ",
        tips: [
          { task: 1, tip: "Recall first." },
          { task: 9, tip: "Out of range" },
          { task: "x" },
        ],
      },
      3,
    );
    expect(summary).toBe("Go.");
    expect([...tips]).toEqual([[0, "Recall first."]]);
  });
});

describe("buildStudyPlan", () => {
  const deps = (overrides = {}) => ({
    getCourseAccess: vi.fn(async () => ({
      ok: true,
      role: "student",
      course: { status: "published" },
    })),
    getCourseForStudent: vi.fn(async () => ({
      title: "Networks",
      materials: [{ id: "m1", title: "U1", type: "pdf", completed: false }],
    })),
    listCourseQuizzes: vi.fn(async () => []),
    listCourseSessions: vi.fn(async () => ({ ok: true, sessions: [] })),
    getPlanInputs: vi.fn(async () => ({
      ok: true,
      tokens: { m1: 2000 },
      weakAreas: [],
      hasFlashcards: false,
    })),
    saveStudyPlan: vi.fn(async () => ({ ok: true })),
    chatJson: vi.fn(async () => ({
      summary: "Plan.",
      tips: [{ task: 1, tip: "Skim first." }],
    })),
    today: () => "2026-11-11",
    ...overrides,
  });
  const settings = {
    hoursPerWeek: 5,
    studyDays: [0, 1, 2, 3, 4],
    targetDate: null,
  };

  it("saves the schedule with the AI summary and tips", async () => {
    const d = deps();
    expect(
      await buildStudyPlan({ courseId: COURSE, settings, locale: "en" }, d),
    ).toEqual({ ok: true, withTips: true });
    expect(d.saveStudyPlan.mock.calls[0][0]).toMatchObject({
      summary: "Plan.",
      tasks: [
        {
          kind: "material",
          refId: "m1",
          title: "U1",
          scheduledOn: "2026-11-11",
          minutes: 20,
          tip: "Skim first.",
        },
      ],
    });
  });

  it("still saves the plan when the AI fails", async () => {
    const d = deps({
      chatJson: vi.fn(async () => {
        throw new Error("down");
      }),
    });
    expect(
      await buildStudyPlan({ courseId: COURSE, settings, locale: "en" }, d),
    ).toEqual({ ok: true, withTips: false });
    expect(d.saveStudyPlan.mock.calls[0][0].summary).toBeNull();
  });

  it("refuses a past target date, an empty plan and non-members", async () => {
    expect(
      await buildStudyPlan(
        {
          courseId: COURSE,
          settings: { ...settings, targetDate: "2026-11-01" },
        },
        deps(),
      ),
    ).toEqual({ ok: false, reason: "past_date" });
    const done = deps({
      getCourseForStudent: vi.fn(async () => ({
        title: "N",
        materials: [{ id: "m1", title: "U1", completed: true }],
      })),
    });
    expect(await buildStudyPlan({ courseId: COURSE, settings }, done)).toEqual({
      ok: false,
      reason: "nothing_to_plan",
    });
    const stranger = deps({
      getCourseAccess: vi.fn(async () => ({ ok: false, reason: "forbidden" })),
    });
    expect(
      await buildStudyPlan({ courseId: COURSE, settings }, stranger),
    ).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("buildStudyPlan with live sessions (FR84)", () => {
  it("adds scheduled live sessions as dated tasks", async () => {
    const saved = vi.fn(async () => ({ ok: true }));
    const result = await buildStudyPlan(
      {
        courseId: COURSE,
        settings: {
          hoursPerWeek: 5,
          studyDays: [0, 1, 2, 3, 4],
          targetDate: null,
        },
        locale: "en",
      },
      {
        getCourseAccess: vi.fn(async () => ({
          ok: true,
          role: "student",
          course: { status: "published" },
        })),
        getCourseForStudent: vi.fn(async () => ({
          title: "N",
          materials: [{ id: "m1", title: "U1", type: "pdf", completed: false }],
        })),
        listCourseQuizzes: vi.fn(async () => []),
        listCourseSessions: vi.fn(async () => ({
          ok: true,
          sessions: [
            {
              id: "live1",
              title: "Q&A",
              status: "scheduled",
              scheduledDate: "2026-11-12T15:00:00Z",
              durationMinutes: 60,
            },
            {
              id: "gone",
              title: "Old",
              status: "cancelled",
              scheduledDate: "2026-11-13T15:00:00Z",
              durationMinutes: 60,
            },
          ],
        })),
        getPlanInputs: vi.fn(async () => ({
          ok: true,
          tokens: {},
          weakAreas: [],
          hasFlashcards: false,
        })),
        saveStudyPlan: saved,
        chatJson: vi.fn(async () => {
          throw new Error("off");
        }),
        today: () => "2026-11-12",
      },
    );
    expect(result.ok).toBe(true);
    expect(
      saved.mock.calls[0][0].tasks.map(
        (t) => `${t.kind}:${t.refId}:${t.scheduledOn}`,
      ),
    ).toEqual(["live:live1:2026-11-12", "material:m1:2026-11-12"]);
  });
});

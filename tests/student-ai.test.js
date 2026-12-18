import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Phase 7 (student AI and extras): the course assistant, flashcards, live
// sessions, the study plan and the Exams tab, all under the course band.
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
  usePathname: () => "/dashboard/learning/c1/assistant",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("@/components/live/live-call-provider", () => ({
  useLiveCall: () => null,
}));
const noop = async () => ({});
vi.mock("@/app/dashboard/learning/[courseId]/flashcards/actions", () => ({
  markFlashcardAction: noop,
  prepareFlashcardsAction: noop,
  restartFlashcardsAction: noop,
}));
vi.mock("@/app/dashboard/learning/[courseId]/plan/actions", () => ({
  buildPlanAction: noop,
  toggleTaskAction: noop,
}));

const { AssistantView } =
  await import("@/app/dashboard/learning/[courseId]/assistant/assistant-view");
const { AnswerText } = await import("@/components/learning/answer-text");
const { FlashcardsView, FlashcardStudy } =
  await import("@/app/dashboard/learning/[courseId]/flashcards/flashcards-view");
const { StudentLiveView } =
  await import("@/app/dashboard/learning/[courseId]/live/student-live-view");
const { StudyPlanView } =
  await import("@/app/dashboard/learning/[courseId]/plan/study-plan-view");

import en from "@/lib/i18n/messages/en.json";
import ar from "@/lib/i18n/messages/ar.json";

const html = (el) => renderToStaticMarkup(el);
const count = (out, re) => (out.match(re) ?? []).length;
const RULE = "border-b-[3px] border-ink";

/** The <a> tag pointing at `href`, whatever the attribute order. */
function linkTag(out, href) {
  return (out.match(/<a [^>]*>/g) ?? []).find((tag) =>
    tag.includes(`href="${href}"`),
  );
}

/** Rules every restyled screen keeps (brief: type scale, radii, separators). */
function expectBoldBasics(out) {
  expect(out).not.toMatch(/text-\[\d+px\]/);
  expect(out).not.toMatch(/rounded-\[[^\]]+\]/);
  expect(out).not.toMatch(/rounded-(xl|md|sm)\b/);
  expect(out).not.toMatch(/\brounded\b(?!-)/);
  expect(out).not.toContain("·");
  expect(out).not.toMatch(/[–—]/);
  // The course band owns the page's h1.
  expect(count(out, /<h1/g)).toBe(0);
  // Old shared button classes are gone.
  expect(out).not.toMatch(/\bbtn-(primary|secondary)\b/);
  // Small gold text on light uses gold-text; ink never sits on a warning fill.
  expect(out).not.toMatch(/bg-warning[^"]*text-ink\b/);
}

/* ------------------------------------------------------------ assistant */

const assistantState = (over = {}) => ({
  ok: true,
  preview: false,
  ready: 3,
  total: 3,
  archived: false,
  sessions: [
    { id: "s1", title: "SMART goals", updatedAt: "2026-12-10T10:00:00Z" },
  ],
  session: null,
  remaining: 48,
  dailyCap: 50,
  ...over,
});

const materials = [
  { id: "m1", title: "Intro" },
  { id: "m2", title: "SMART goals" },
];

describe("assistant (67:2 / 67:166)", () => {
  it("empty chat: 44px starters, gold new conversation, the daily limit", () => {
    const out = html(
      h(AssistantView, {
        courseId: "c1",
        courseTitle: "Lesson planning",
        materials,
        state: assistantState(),
      }),
    );
    expectBoldBasics(out);
    expect(out).toMatch(/<h2 [^>]*font-display/);
    expect(out).toContain("StudentAI.assistant.emptyTitle");
    // The intro is not repeated in the side panel.
    expect(count(out, /StudentAI\.assistant\.emptyBody/g)).toBe(1);
    // Starters are 44px buttons.
    expect(count(out, /<button [^>]*min-h-11[^>]*>/g)).toBeGreaterThanOrEqual(
      3,
    );
    // New conversation is the gold button.
    expect(linkTag(out, "/dashboard/learning/c1/assistant")).toContain(
      "bg-warm",
    );
    // The existing 50-a-day limit copy stays.
    expect(out).toContain("StudentAI.assistant.remaining(48)");
    expect(out).toContain("StudentAI.assistant.dailyCap(50)");
    expect(out).toContain("StudentAI.assistant.checkAnswers");
    // Composer: labelled textarea, 44px round send button.
    expect(out).toContain('for="assistant-question"');
    expect(out).toMatch(
      /<button type="submit"[^>]*class="[^"]*h-11 w-11[^"]*rounded-full/,
    );
  });

  it("conversation: a log of messages, user bubbles and cited sources", () => {
    const out = html(
      h(AssistantView, {
        courseId: "c1",
        courseTitle: "Lesson planning",
        materials,
        state: assistantState({
          session: {
            id: "s1",
            messages: [
              {
                id: "u1",
                role: "user",
                content: "What is SMART?",
                citations: [],
              },
              {
                id: "a1",
                role: "assistant",
                content: "A goal format [1].",
                citations: [
                  {
                    index: 1,
                    materialId: "m2",
                    materialTitle: "SMART goals",
                    pageStart: 1,
                    pageEnd: 2,
                  },
                ],
              },
            ],
          },
        }),
      }),
    );
    expectBoldBasics(out);
    // The log itself is quiet; a separate status line announces answers.
    expect(out).toMatch(/<ol [^>]*role="log"/);
    expect(out).not.toMatch(/<ol [^>]*aria-(live|busy)=/);
    expect(out).toMatch(/<p role="status" class="sr-only">/);
    // The history is a plain heading, not a collapsible <details>.
    expect(out).not.toContain("<details");
    expect(out).toMatch(/<h2 [^>]*id="assistant-history"/);
    // The composer pill shows a focus ring.
    expect(out).toContain("focus-within:outline-2");
    // The open conversation is marked current in the list.
    expect(linkTag(out, "/dashboard/learning/c1/assistant?s=s1")).toContain(
      'aria-current="page"',
    );
    // User bubble is a dark ink fill.
    expect(out).toMatch(/bg-ink[^"]*text-paper[^>]*>What is SMART\?/);
    // Source chip links to the page and is at least 24px tall.
    expect(linkTag(out, "/dashboard/learning/c1?m=m2&amp;p=1")).toContain(
      "min-h-9",
    );
    // The cite mark in the answer is a 24px button.
    expect(out).toMatch(/<button [^>]*class="[^"]*min-h-6 min-w-6/);
    expect(out).toContain("StudentAI.assistant.pages(1,2)");
  });

  it("owner preview: a note, no conversations list, no daily limit", () => {
    const out = html(
      h(AssistantView, {
        courseId: "c1",
        courseTitle: "Lesson planning",
        materials,
        state: assistantState({ preview: true, remaining: null, sessions: [] }),
      }),
    );
    expectBoldBasics(out);
    expect(out).toContain("StudentAI.assistant.previewNote");
    expect(out).not.toContain("StudentAI.assistant.remaining");
    expect(out).not.toContain("StudentAI.assistant.dailyCap");
  });

  it("not ready: an empty card that says why", () => {
    const out = html(
      h(AssistantView, {
        courseId: "c1",
        courseTitle: "Lesson planning",
        materials,
        state: assistantState({ ready: 0, total: 0 }),
      }),
    );
    expectBoldBasics(out);
    expect(out).toContain("StudentAI.assistant.notReady.noMaterial.title");
    expect(out).toContain("border-dashed");
  });

  it("answer text: body size, cite marks without fixed pixel sizes", () => {
    const out = html(
      h(AnswerText, {
        text: "Use **SMART** and `code` [1] and [2].",
        citations: [{ index: 1 }],
        citeLabel: (n) => `Source ${n}`,
      }),
    );
    expect(out).not.toMatch(/text-\[\d+px\]/);
    expect(out).not.toMatch(/\brounded\b(?!-)/);
    expect(out).toContain("text-base");
    expect(out).toContain('aria-label="Source 1"');
  });
});

/* ------------------------------------------------------------ flashcards */

const deck = (over = {}) => ({
  ok: true,
  preview: false,
  archived: false,
  preparing: 0,
  waitingForMaterial: false,
  materials: [
    { id: "m1", title: "Intro", count: 2, state: "ready" },
    { id: "m2", title: "SMART goals", count: 1, state: "ready" },
  ],
  cards: [
    {
      id: "k1",
      materialId: "m1",
      materialTitle: "Intro",
      question: "Q1?",
      term: "T1",
      explanation: "E1",
      page: 1,
      status: "known",
    },
    {
      id: "k2",
      materialId: "m1",
      materialTitle: "Intro",
      question: "Q2?",
      term: "T2",
      explanation: "E2",
      page: null,
      status: "review",
    },
    {
      id: "k3",
      materialId: "m2",
      materialTitle: "SMART goals",
      question: "Q3?",
      term: "T3",
      explanation: "E3",
      page: 2,
      status: null,
    },
  ],
  ...over,
});

describe("flashcards (67:331 / 67:501)", () => {
  it("setup: deck stats panel, filter pills, 44px study and shuffle", () => {
    const out = html(h(FlashcardsView, { courseId: "c1", deck: deck() }));
    expectBoldBasics(out);
    expect(out).toContain("StudentAI.flashcards.deckTitle");
    // Three stats as a description list: 3 cards, 1 learned, 1 to review.
    expect(out).toMatch(/<dl/);
    expect(out).toContain("StudentAI.flashcards.stats.cards");
    expect(out).toContain("StudentAI.flashcards.stats.learned");
    expect(out).toContain("StudentAI.flashcards.stats.review");
    // Material filter: toggle pills.
    expect(count(out, /aria-pressed="(true|false)"/g)).toBe(3);
    expect(out).toContain("StudentAI.flashcards.study(3)");
    expect(out).toContain("StudentAI.flashcards.shuffle");
    expect(out).toMatch(
      /<button [^>]*class="[^"]*min-h-11[^>]*>.*StudentAI\.flashcards\.shuffle/,
    );
  });

  it("study: a big position count, the step bar, a flip card, two 44px marks", () => {
    const card = deck().cards[0];
    const out = html(
      h(FlashcardStudy, {
        courseId: "c1",
        card,
        position: 2,
        total: 3,
        flipped: true,
        onFlip() {},
        onMark() {},
        onBack() {},
        onStop() {},
      }),
    );
    expectBoldBasics(out);
    expect(out).toContain("StudentAI.flashcards.position(2,3)");
    expect(out).toContain("StudentAI.flashcards.ofCards(3)");
    expect(out).toMatch(
      /role="img"[^>]*aria-label="StudentAI\.flashcards\.position\(2,3\)"/,
    );
    expect(out).toContain("StudentAI.flashcards.reviewAgain");
    expect(out).toContain("StudentAI.flashcards.gotIt");
    // The flip button has a constant name and reports its state; the faces sit
    // outside it, and a polite live region reads the visible face.
    const flip = (out.match(/<button [^>]*aria-pressed="true"[^>]*>/g) ??
      [])[0];
    expect(flip).toContain('aria-label="StudentAI.flashcards.flip"');
    expect(out).toMatch(
      /<button [^>]*aria-label="StudentAI\.flashcards\.flip"[^>]*><\/button>/,
    );
    expect(out).toMatch(
      /<p class="sr-only" aria-live="polite">StudentAI\.flashcards\.answer: T1\. E1<\/p>/,
    );
    expect(out).toMatch(
      /<button [^>]*min-h-11[^>]*>.*StudentAI\.flashcards\.gotIt/,
    );
    // The card edge is a 2px ink border on the 24px radius.
    expect(out).toMatch(
      /border-2 border-ink[^"]*rounded-3xl|rounded-3xl[^"]*border-2 border-ink/,
    );
    // The source names the page without a middle dot.
    expect(out).toContain("StudentAI.flashcards.sourcePage(1)");
  });

  it("empty deck: an empty card", () => {
    const out = html(
      h(FlashcardsView, {
        courseId: "c1",
        deck: deck({ cards: [], materials: [] }),
      }),
    );
    expectBoldBasics(out);
    expect(out).toContain("StudentAI.flashcards.empty.noMaterial.title");
    expect(out).toContain("border-dashed");
  });
});

/* ------------------------------------------------------------ live */

const session = (over) => ({
  id: "l1",
  title: "Lesson plan review",
  description: "Bring a plan.",
  scheduledDate: "2026-12-19T15:00:00Z",
  durationMinutes: 60,
  phase: "upcoming",
  ...over,
});

describe("live (67:672 / 67:842)", () => {
  it("next session hero, past sessions under a section head, no reminder promise", () => {
    const out = html(
      h(StudentLiveView, {
        courseId: "c1",
        state: {
          ok: true,
          sessions: [
            session({
              id: "p1",
              title: "Workshop",
              phase: "ended",
              scheduledDate: "2026-11-04T15:00:00Z",
            }),
            session({}),
            session({
              id: "l2",
              title: "Second",
              scheduledDate: "2026-12-26T15:00:00Z",
            }),
          ],
        },
      }),
    );
    expectBoldBasics(out);
    expect(out).toContain("Live.student.next");
    expect(out).toMatch(/<h2 [^>]*>.*Lesson plan review/);
    // The hero date sits on a green block.
    expect(out).toContain('data-surface="green"');
    // Past and the rest of upcoming use SectionHead.
    expect(out).toContain(RULE);
    expect(out).toContain("Live.student.past");
    expect(out).toContain("Live.student.upcoming");
    expect(out).toContain("Second");
    // M7: nothing promises a reminder; calendar export is deferred.
    expect(out).not.toMatch(/notify|remind|calendar/i);
  });

  it("live now: a 44px Join link to the call room", () => {
    const out = html(
      h(StudentLiveView, {
        courseId: "c1",
        state: { ok: true, sessions: [session({ phase: "live" })] },
      }),
    );
    expectBoldBasics(out);
    expect(out).toContain("Live.student.liveNow");
    expect(linkTag(out, "/dashboard/live/l1")).toContain("min-h-11");
  });

  it("nothing scheduled: an empty card", () => {
    const out = html(
      h(StudentLiveView, { courseId: "c1", state: { ok: true, sessions: [] } }),
    );
    expectBoldBasics(out);
    expect(out).toContain("Live.student.noneUpcoming");
    expect(out).toContain("border-dashed");
  });
});

/* ------------------------------------------------------------ study plan */

const plan = {
  hoursPerWeek: 5,
  studyDays: [0, 1, 2],
  targetDate: "2026-12-27",
  summary: "Ten days of study.",
  stats: { totalMinutes: 90, lastDay: "2026-12-27", hoursNeeded: 7 },
  tasks: [
    {
      id: "t1",
      kind: "material",
      refId: "m1",
      title: "Intro",
      minutes: 30,
      scheduledOn: "2026-12-17",
      done: false,
      tip: "Write a goal.",
    },
    {
      id: "t2",
      kind: "flashcards",
      refId: null,
      title: "",
      minutes: 10,
      scheduledOn: "2026-12-18",
      done: true,
    },
    {
      id: "t3",
      kind: "quiz",
      refId: "q1",
      title: "Quiz one",
      minutes: 15,
      scheduledOn: "2026-12-21",
      done: false,
    },
    {
      id: "t4",
      kind: "live",
      refId: null,
      title: "Live review",
      minutes: 60,
      scheduledOn: "2026-12-27",
      done: false,
    },
  ],
};
const course = { id: "c1", title: "Lesson planning", materials };

describe("study plan (60:584 / 60:886)", () => {
  it("board: title, settings panel, day rows, 24px checkboxes, overdue tag", () => {
    const out = html(
      h(StudyPlanView, {
        course,
        state: { ok: true, preview: false, plan, today: "2026-12-18" },
      }),
    );
    expectBoldBasics(out);
    expect(out).toMatch(/<h2 [^>]*font-display[^>]*>StudentAI\.plan\.title/);
    expect(out).toContain("StudentAI.plan.settingsTitle");
    expect(out).toContain("StudentAI.plan.hoursValue(5)");
    expect(out).toContain("StudentAI.plan.change");
    // Today and the weeks use SectionHead.
    expect(out).toContain(RULE);
    expect(out).toContain('role="progressbar"');
    // Checkboxes are at least 24px.
    expect(count(out, /role="checkbox"[^>]*class="[^"]*h-6 w-6/g)).toBe(4);
    // The checkbox name is the task; its state comes from aria-checked only.
    expect(out).toMatch(
      /role="checkbox" aria-checked="false" aria-label="Quiz one"/,
    );
    expect(out).not.toContain("plan.markDone");
    expect(out).toContain("StudentAI.plan.overdue");
    // Too little time: a warning fill with the warning foreground text.
    expect(out).toMatch(/bg-warning[^"]*text-warning-foreground/);
  });

  it("setup: 44px day toggles, the hours slider, gold build button", () => {
    const out = html(
      h(StudyPlanView, {
        course,
        state: { ok: true, preview: true, plan: null, today: "2026-12-18" },
      }),
    );
    expectBoldBasics(out);
    expect(out).toContain("StudentAI.plan.previewNote");
    expect(out).toContain("StudentAI.plan.setupTitle");
    expect(
      count(out, /aria-pressed="(true|false)"[^>]*class="[^"]*min-h-11/g),
    ).toBe(7);
    expect(out).toMatch(/<button type="submit"[^>]*bg-warm/);
    expect(out).toContain('type="range"');
    // The slider value is not read out on every step.
    expect(out).toMatch(/<output [^>]*aria-live="off"/);
  });
});

/* ------------------------------------------------------------ i18n */

describe("phase 7 i18n", () => {
  const keys = [
    ["StudentAI", "assistant", "dailyCap"],
    ["StudentAI", "assistant", "checkAnswers"],
    ["StudentAI", "flashcards", "deckTitle"],
    ["StudentAI", "flashcards", "ofCards"],
    ["StudentAI", "flashcards", "stats", "cards"],
    ["StudentAI", "flashcards", "stats", "learned"],
    ["StudentAI", "flashcards", "stats", "review"],
    ["StudentAI", "plan", "settingsTitle"],
    ["Live", "student", "next"],
    ["StudentAI", "assistant", "answerReady"],
    ["StudentAI", "flashcards", "flip"],
  ];
  const get = (obj, path) => path.reduce((o, k) => o?.[k], obj);

  it("every new key exists in both languages, Arabic in Arabic", () => {
    for (const path of keys) {
      expect(typeof get(en, path), path.join(".")).toBe("string");
      expect(get(ar, path), path.join(".")).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("page ranges use a plain hyphen, not an en dash", () => {
    expect(en.StudentAI.assistant.pages).not.toMatch(/[–—]/);
    expect(ar.StudentAI.assistant.pages).not.toMatch(/[–—]/);
  });

  it("the orphaned live title and subtitle are gone", () => {
    expect(en.Live.student.subtitle).toBeUndefined();
    expect(ar.Live.student.subtitle).toBeUndefined();
  });
});

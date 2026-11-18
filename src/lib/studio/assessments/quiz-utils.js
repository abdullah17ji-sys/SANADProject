import { QuizSchema } from "@/lib/studio/schemas";

/**
 * Pure helpers for AI Studio assessments (lesson quizzes + final exam). Browser-safe: no
 * secrets, no server imports — used by the service (post-processing model output) and by the
 * editor / student preview in the client.
 */

export const QUESTION_TYPES = ["mcq", "true_false"];
export const DIFFICULTIES = ["easy", "medium", "hard"];
export const MCQ_MIN_OPTIONS = 3;
export const MCQ_MAX_OPTIONS = 5;
export const MAX_QUESTIONS = 50;

/** True/False labels in the course language. Index 0 is always "True". */
export const TRUE_FALSE_LABELS = {
  en: ["True", "False"],
  ar: ["صح", "خطأ"],
};

export function trueFalseLabels(language) {
  return TRUE_FALSE_LABELS[language] ?? TRUE_FALSE_LABELS.en;
}

/** Catch-all options that make a question guessable ("all of the above", "كل ما سبق"...). */
const CATCH_ALL =
  /\b(all|none|both|neither) of (the )?(above|these|them)\b|\bboth [a-e] and [a-e]\b|(جميع|كل|كافة)\s*(ما\s*)?(سبق|الإجابات|الاجابات|الخيارات)|(لا\s*شيء|ليس\s*أيًّ?ا?|لا\s*أحد)\s*(مما|من)\s*(سبق|ذكر)|(لا\s*شيء|ولا\s*واحد)\s*مما\s*سبق/i;

export function isCatchAllOption(option) {
  return CATCH_ALL.test(String(option ?? ""));
}

// --- Deterministic shuffling ----------------------------------------------------------------

/** 32-bit FNV-1a hash of a string. */
export function hashString(value) {
  let h = 0x811c9dc5;
  const s = String(value);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 PRNG -> function returning floats in [0, 1). */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Shuffle an MCQ's options deterministically (same seed -> same order) and move answerIndex
 * along with the correct option. True/false questions keep the canonical True, False order.
 * @template {{ type: string, options: string[], answerIndex: number }} Q
 * @param {Q} question
 * @param {string} seed  e.g. `${lessonId}:${question.id}`
 * @returns {Q}
 */
export function shuffleQuestion(question, seed) {
  if (question.type !== "mcq" || question.options.length < 2) return question;
  const rand = seededRandom(hashString(seed));
  const order = question.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    ...question,
    options: order.map((i) => question.options[i]),
    answerIndex: order.indexOf(question.answerIndex),
  };
}

// --- Model output -> Quiz -------------------------------------------------------------------

/**
 * Turn validated model questions into QuizSchema questions: stable ids, canonical true/false
 * options, objective text resolved from its index, options shuffled per question.
 *
 * @param {Array<{ type: "mcq" | "true_false", prompt: string, options?: string[],
 *   answerIndex?: number, answer?: boolean, explanation: string, difficulty?: string,
 *   objectiveIndex?: number, outcomeIndex?: number }>} drafts
 * @param {{ language: string, objectives?: string[], idPrefix?: string, seed: string }} opts
 */
export function finalizeQuestions(drafts, { language, objectives = [], idPrefix = "q", seed }) {
  const [trueLabel, falseLabel] = trueFalseLabels(language);
  // Balanced correct-answer positions across the quiz: positions 0..3 repeated in a seeded
  // random order, so a 6-MCQ quiz never ends up with most answers in the same slot.
  const mcqCount = drafts.filter((d) => d.type !== "true_false").length;
  const slots = Array.from({ length: mcqCount }, (_, k) => k % 4);
  const rand = seededRandom(hashString(`${seed}:positions`));
  for (let k = slots.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1));
    [slots[k], slots[j]] = [slots[j], slots[k]];
  }
  let mcqIndex = 0;
  return drafts.map((draft, i) => {
    const id = `${idPrefix}${i + 1}`;
    const base = {
      id,
      type: draft.type,
      prompt: draft.prompt.trim(),
      explanation: draft.explanation.trim(),
      difficulty: DIFFICULTIES.includes(draft.difficulty) ? draft.difficulty : "medium",
      objective: (objectives[draft.objectiveIndex ?? draft.outcomeIndex] ?? "").slice(0, 300),
    };
    if (draft.type === "true_false") {
      return { ...base, options: [trueLabel, falseLabel], answerIndex: draft.answer ? 0 : 1 };
    }
    const shuffled = shuffleQuestion(
      { ...base, options: draft.options.map((o) => o.trim()), answerIndex: draft.answerIndex },
      `${seed}:${id}`,
    );
    const slot = slots[mcqIndex++];
    if (slot == null || slot >= shuffled.options.length || slot === shuffled.answerIndex) return shuffled;
    // Move the correct option into its assigned slot (swap keeps the distractor order random).
    const options = [...shuffled.options];
    [options[slot], options[shuffled.answerIndex]] = [options[shuffled.answerIndex], options[slot]];
    return { ...shuffled, options, answerIndex: slot };
  });
}

// --- Editor helpers -------------------------------------------------------------------------

/** Next free "<prefix><n>" id for a new question. */
export function nextQuestionId(questions, prefix = "q") {
  const used = new Set(questions.map((q) => q.id));
  let n = questions.length + 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/** An empty question for the editor. */
export function blankQuestion(type, { id, language }) {
  const base = { id, type, prompt: "", explanation: "", difficulty: "medium", objective: "" };
  if (type === "true_false") return { ...base, options: trueFalseLabels(language), answerIndex: 0 };
  return { ...base, options: ["", "", "", ""], answerIndex: 0 };
}

/** Switch a question's type, keeping what still makes sense. */
export function changeQuestionType(question, type, language) {
  if (question.type === type) return question;
  if (type === "true_false") {
    return { ...question, type, options: trueFalseLabels(language), answerIndex: 0 };
  }
  return { ...question, type, options: ["", "", "", ""], answerIndex: 0 };
}

/** Remove one option of an MCQ and keep answerIndex pointing at the same option. */
export function removeOption(question, index) {
  if (question.type !== "mcq" || question.options.length <= MCQ_MIN_OPTIONS) return question;
  const options = question.options.filter((_, i) => i !== index);
  let answerIndex = question.answerIndex;
  if (index === answerIndex) answerIndex = 0;
  else if (index < answerIndex) answerIndex -= 1;
  return { ...question, options, answerIndex };
}

/** Move an item of a list by delta (-1 up, +1 down); out-of-range moves are no-ops. */
export function moveItem(list, index, delta) {
  const to = index + delta;
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[to]] = [copy[to], copy[index]];
  return copy;
}

/**
 * Validate an edited quiz with QuizSchema plus the authoring rules the schema can't express
 * (distinct options, ids unique). Returns the parsed quiz or a map of problems:
 *   { ok: true, quiz } | { ok: false, quizErrors: string[], questionErrors: Record<number, string[]> }
 * Error codes are i18n keys (Studio.assessments.validation.*).
 */
export function validateQuiz(quiz) {
  const questionErrors = {};
  const quizErrors = [];
  const add = (i, code) => {
    if (i == null) {
      if (!quizErrors.includes(code)) quizErrors.push(code);
      return;
    }
    (questionErrors[i] ??= []).includes(code) || questionErrors[i].push(code);
  };

  const parsed = QuizSchema.safeParse(quiz);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [root, index, field] = issue.path;
      if (root === "questions" && typeof index === "number") {
        add(index, field ? `field_${field}` : "field_question");
      } else if (root === "questions") {
        add(null, "questions");
      } else {
        add(null, `field_${root ?? "quiz"}`);
      }
    }
  }

  const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
  const ids = new Set();
  questions.forEach((q, i) => {
    if (ids.has(q?.id)) add(i, "duplicate_id");
    ids.add(q?.id);
    const options = Array.isArray(q?.options) ? q.options : [];
    if (q?.type === "mcq") {
      if (options.length < MCQ_MIN_OPTIONS || options.length > MCQ_MAX_OPTIONS) add(i, "option_count");
      const normalized = options.map((o) => String(o).trim().toLowerCase()).filter(Boolean);
      if (new Set(normalized).size !== normalized.length) add(i, "duplicate_options");
    } else if (q?.type === "true_false" && options.length !== 2) {
      add(i, "option_count");
    }
  });

  if (quizErrors.length || Object.keys(questionErrors).length) {
    return { ok: false, quizErrors, questionErrors };
  }
  return { ok: true, quiz: parsed.data };
}

// --- Student preview ------------------------------------------------------------------------

/**
 * Score a set of answers.
 * @param {{ questions: Array<{ id: string, answerIndex: number }>, passingScore?: number }} quiz
 * @param {Record<string, number>} answers  question id -> chosen option index
 */
export function scoreQuiz(quiz, answers) {
  const questions = quiz?.questions ?? [];
  const results = questions.map((q) => {
    const chosen = answers?.[q.id];
    const answered = Number.isInteger(chosen);
    return { id: q.id, chosen: answered ? chosen : null, correct: answered && chosen === q.answerIndex };
  });
  const correct = results.filter((r) => r.correct).length;
  const total = questions.length;
  const percent = total ? Math.round((correct / total) * 100) : 0;
  const passingScore = quiz?.passingScore ?? 70;
  return { correct, total, percent, passed: total > 0 && percent >= passingScore, results };
}

/** Counts used in the overview. */
export function quizStats(quiz) {
  const questions = quiz?.questions ?? [];
  const byType = { mcq: 0, true_false: 0 };
  const byDifficulty = { easy: 0, medium: 0, hard: 0 };
  for (const q of questions) {
    if (q.type in byType) byType[q.type]++;
    if (q.difficulty in byDifficulty) byDifficulty[q.difficulty]++;
  }
  return { total: questions.length, byType, byDifficulty };
}

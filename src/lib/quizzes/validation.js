import { z } from "zod";

/**
 * Pure validation for quiz authoring. No I/O: shared by the Server Actions
 * (the real gate) and unit tests. The database re-checks the same rules.
 */

export const QUIZ_LIMITS = {
  titleMax: 200,
  durationMax: 600,
  questionMax: 1000,
  optionMax: 300,
  answerMax: 500,
  optionsMin: 2,
  optionsMax: 6,
};

export const QUESTION_TYPES = ["mcq", "short_answer"];
export const DIFFICULTIES = ["easy", "medium", "hard"];
export const QUIZ_STATUSES = ["draft", "published"];

const uuid = z.string().uuid();
export const idSchema = uuid;

const duration = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((v) => (typeof v === "string" ? v.trim() : v))
  .transform((v) => (v === "" || v == null ? null : Number(v)))
  .pipe(z.number().int().min(1).max(QUIZ_LIMITS.durationMax).nullable());

export const createQuizSchema = z.object({
  courseId: uuid,
  title: z.string().trim().min(1).max(QUIZ_LIMITS.titleMax),
  duration,
});

export const updateQuizSchema = z.object({
  quizId: uuid,
  title: z.string().trim().min(1).max(QUIZ_LIMITS.titleMax),
  duration,
});

/** Options arrive as a list of strings; blanks are dropped, duplicates are an error. */
function cleanOptions(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((o) => String(o ?? "").trim()).filter(Boolean);
}

export const questionSchema = z
  .object({
    type: z.enum(QUESTION_TYPES),
    difficulty: z.enum(DIFFICULTIES),
    text: z.string().trim().min(1).max(QUIZ_LIMITS.questionMax),
    options: z
      .array(z.string())
      .max(QUIZ_LIMITS.optionsMax + 4)
      .optional()
      .default([]),
    answer: z.string().trim().min(1).max(QUIZ_LIMITS.answerMax),
  })
  .transform((q) => ({
    ...q,
    options: q.type === "mcq" ? cleanOptions(q.options) : [],
  }))
  .superRefine((q, ctx) => {
    if (q.type !== "mcq") return;
    if (
      q.options.length < QUIZ_LIMITS.optionsMin ||
      q.options.length > QUIZ_LIMITS.optionsMax
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "options_count",
      });
    }
    if (q.options.some((o) => o.length > QUIZ_LIMITS.optionMax)) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "option_too_long",
      });
    }
    if (new Set(q.options).size !== q.options.length) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "options_duplicate",
      });
    }
    if (!q.options.includes(q.answer)) {
      ctx.addIssue({
        code: "custom",
        path: ["answer"],
        message: "answer_not_in_options",
      });
    }
  });

export const createQuestionSchema = z.object({
  quizId: uuid,
  question: questionSchema,
});
export const updateQuestionSchema = z.object({
  questionId: uuid,
  question: questionSchema,
});

/** { field: code } for a zod error, one entry per field. */
export function quizFieldErrors(zodError) {
  const out = {};
  for (const issue of zodError.issues) {
    const field = issue.path.find((p) => p !== "question") ?? "form";
    if (out[field]) continue;
    if (issue.code === "custom") out[field] = issue.message;
    else if (issue.code === "too_small") out[field] = "required";
    else if (issue.code === "too_big") out[field] = "too_long";
    else out[field] = "invalid";
  }
  return out;
}

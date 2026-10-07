import { z } from "zod";

/**
 * Pure validation for the course survey. No I/O: shared by the Server Actions
 * (the real gate) and unit tests. The database re-checks the same rules
 * (question length, 2–8 options, answers in submit_course_survey()).
 */

export const SURVEY_LIMITS = {
  textMax: 1000,
  optionMax: 200,
  optionsMin: 2,
  optionsMax: 8,
  openTextMax: 2000,
  minResponses: 5,
};

export const SURVEY_QUESTION_TYPES = ["rating", "multiple_choice", "open_text"];
export const SURVEY_STATUSES = ["draft", "published"];
export const RATING_VALUES = [1, 2, 3, 4, 5];

const uuid = z.string().uuid();
export const idSchema = uuid;

/** Options arrive as a list of strings; blanks are dropped, duplicates are an error. */
function cleanOptions(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((o) => String(o ?? "").trim()).filter(Boolean);
}

export const surveyQuestionSchema = z
  .object({
    type: z.enum(SURVEY_QUESTION_TYPES),
    text: z.string().trim().min(1).max(SURVEY_LIMITS.textMax),
    options: z
      .array(z.string())
      .max(SURVEY_LIMITS.optionsMax + 4)
      .optional()
      .default([]),
  })
  .transform((q) => ({
    ...q,
    options: q.type === "multiple_choice" ? cleanOptions(q.options) : [],
  }))
  .superRefine((q, ctx) => {
    if (q.type !== "multiple_choice") return;
    if (
      q.options.length < SURVEY_LIMITS.optionsMin ||
      q.options.length > SURVEY_LIMITS.optionsMax
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "options_count",
      });
    }
    if (q.options.some((o) => o.length > SURVEY_LIMITS.optionMax)) {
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
  });

export const createSurveyQuestionSchema = z.object({
  courseId: uuid,
  question: surveyQuestionSchema,
});
export const updateSurveyQuestionSchema = z.object({
  questionId: uuid,
  question: surveyQuestionSchema,
});

/** { field: code } for a zod error, one entry per field. */
export function surveyFieldErrors(zodError) {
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

/**
 * The student's answers checked against the questions, before they're sent.
 * Rating and multiple choice are required, open text is optional.
 * Returns { answers, errors } — `errors` maps question id -> code.
 */
export function checkSurveyAnswers(questions, raw) {
  const input =
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const answers = {};
  const errors = {};
  for (const q of questions) {
    const value = input[q.id];
    if (q.type === "rating") {
      const n = Number(value);
      if (RATING_VALUES.includes(n)) answers[q.id] = n;
      else errors[q.id] = "required";
    } else if (q.type === "multiple_choice") {
      const text = typeof value === "string" ? value.trim() : "";
      if (text && q.options.includes(text)) answers[q.id] = text;
      else errors[q.id] = "required";
    } else {
      const text = typeof value === "string" ? value.trim() : "";
      if (text.length > SURVEY_LIMITS.openTextMax) errors[q.id] = "too_long";
      else if (text) answers[q.id] = text;
    }
  }
  return { answers, errors };
}

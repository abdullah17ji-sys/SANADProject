"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createSurveyQuestionSchema,
  idSchema,
  surveyFieldErrors,
  SURVEY_STATUSES,
  updateSurveyQuestionSchema,
} from "@/lib/surveys/validation";
import {
  addQuestion,
  createSurvey,
  deleteQuestion,
  reorderQuestions,
  setSurveyRequired,
  setSurveyStatus,
  updateQuestion,
} from "@/repositories/survey-repository";
import { summarizeOpenAnswers } from "@/services/survey-summary-service";

/**
 * Server Actions for the course survey (instructor). Reachable by direct POST,
 * so each one validates its own input and leans on the repository, which
 * re-reads the session and runs under RLS. The database locks the questions
 * once someone answered.
 */

function refresh() {
  revalidatePath("/dashboard/courses", "layout");
}

const text = (form, key) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

function readQuestion(form) {
  const values = {
    type: text(form, "type"),
    text: text(form, "text"),
    options: form
      .getAll("options")
      .map((o) => (typeof o === "string" ? o.trim() : "")),
  };
  return { values, question: values };
}

export async function createSurveyAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  if (!courseId.success) return { error: "invalid" };
  const result = await createSurvey(courseId.data);
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

export async function setSurveyRequiredAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  if (!courseId.success) return { error: "invalid" };
  const result = await setSurveyRequired(
    courseId.data,
    formData.get("isRequired") === "true",
  );
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

export async function setSurveyStatusAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  const status = z.enum(SURVEY_STATUSES).safeParse(formData.get("status"));
  if (!courseId.success || !status.success) return { error: "invalid" };
  const result = await setSurveyStatus(courseId.data, status.data);
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

export async function addSurveyQuestionAction(_prev, formData) {
  const { values, question } = readQuestion(formData);
  const parsed = createSurveyQuestionSchema.safeParse({
    courseId: text(formData, "courseId"),
    question,
  });
  if (!parsed.success)
    return {
      error: "invalid",
      fields: surveyFieldErrors(parsed.error),
      values,
    };

  const result = await addQuestion(parsed.data);
  if (!result.ok) return { error: result.reason, values };

  refresh();
  // A fresh timestamp remounts the form empty.
  return { ok: true, savedAt: Date.now() };
}

export async function updateSurveyQuestionAction(_prev, formData) {
  const { values, question } = readQuestion(formData);
  const parsed = updateSurveyQuestionSchema.safeParse({
    questionId: text(formData, "questionId"),
    question,
  });
  if (!parsed.success)
    return {
      error: "invalid",
      fields: surveyFieldErrors(parsed.error),
      values,
    };

  const result = await updateQuestion(parsed.data);
  if (!result.ok) return { error: result.reason, values };

  refresh();
  return { ok: true, savedAt: Date.now() };
}

export async function deleteSurveyQuestionAction(questionId) {
  const id = idSchema.safeParse(questionId);
  if (!id.success) return { error: "invalid" };
  const result = await deleteQuestion(id.data);
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

export async function reorderSurveyQuestionsAction(courseId, orderedIds) {
  const parsed = z
    .object({ courseId: idSchema, orderedIds: z.array(idSchema).max(200) })
    .safeParse({ courseId, orderedIds });
  if (!parsed.success) return { error: "invalid" };
  const result = await reorderQuestions(
    parsed.data.courseId,
    parsed.data.orderedIds,
  );
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

/** FR88: AI summary of one open-text question's answers (course owner only). */
export async function summarizeAnswersAction(courseId, questionId, locale) {
  const course = idSchema.safeParse(courseId);
  const question = idSchema.safeParse(questionId);
  if (!course.success || !question.success)
    return { ok: false, reason: "invalid" };
  return summarizeOpenAnswers({
    courseId: course.data,
    questionId: question.data,
    locale: locale === "ar" ? "ar" : "en",
  });
}

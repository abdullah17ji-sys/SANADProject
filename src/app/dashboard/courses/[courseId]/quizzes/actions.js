"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createQuizSchema,
  updateQuizSchema,
  createQuestionSchema,
  updateQuestionSchema,
  quizFieldErrors,
  idSchema,
  QUIZ_STATUSES,
} from "@/lib/quizzes/validation";
import {
  createQuiz,
  updateQuiz,
  setQuizStatus,
  deleteQuiz,
  addQuestion,
  updateQuestion,
  deleteQuestion,
  reorderQuestions,
} from "@/repositories/quiz-repository";
import { generateSettingsSchema } from "@/lib/quizzes/generate";
import { generateQuizQuestions } from "@/services/quiz-generation-service";

/**
 * Server Actions for quiz authoring. Reachable by direct POST, so each one
 * validates its own input and leans on the repository, which re-reads the
 * session and runs under RLS. redirect() throws, so it stays outside try/catch
 * and after every error return.
 */

function refresh() {
  revalidatePath("/dashboard/courses", "layout");
}

const text = (form, key) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

/** Reads the question form: option inputs plus the index of the correct one. */
function readQuestion(form) {
  const type = text(form, "type");
  const options = form
    .getAll("options")
    .map((o) => (typeof o === "string" ? o.trim() : ""));
  const answer =
    type === "mcq"
      ? (options[Number(text(form, "correctIndex"))] ?? "")
      : text(form, "answer");
  return {
    values: {
      type,
      difficulty: text(form, "difficulty"),
      text: text(form, "text"),
      options,
      correctIndex: text(form, "correctIndex"),
      answer: type === "mcq" ? "" : answer,
    },
    question: {
      type,
      difficulty: text(form, "difficulty"),
      text: text(form, "text"),
      options,
      answer,
    },
  };
}

export async function createQuizAction(_prev, formData) {
  const values = {
    courseId: text(formData, "courseId"),
    title: text(formData, "title"),
    duration: text(formData, "duration"),
  };
  const parsed = createQuizSchema.safeParse(values);
  if (!parsed.success)
    return { error: "invalid", fields: quizFieldErrors(parsed.error), values };

  const result = await createQuiz(parsed.data);
  if (!result.ok) return { error: result.reason, values };

  refresh();
  redirect(`/dashboard/courses/${parsed.data.courseId}/quizzes/${result.id}`);
}

export async function updateQuizAction(_prev, formData) {
  const values = {
    quizId: text(formData, "quizId"),
    title: text(formData, "title"),
    duration: text(formData, "duration"),
  };
  const parsed = updateQuizSchema.safeParse(values);
  if (!parsed.success)
    return { error: "invalid", fields: quizFieldErrors(parsed.error), values };

  const result = await updateQuiz(parsed.data);
  if (!result.ok) return { error: result.reason, values };

  refresh();
  return {
    ok: true,
    savedAt: Date.now(),
    values: {
      ...values,
      title: parsed.data.title,
      duration:
        parsed.data.duration == null ? "" : String(parsed.data.duration),
    },
  };
}

export async function setQuizStatusAction(_prev, formData) {
  const id = idSchema.safeParse(formData.get("quizId"));
  const status = z.enum(QUIZ_STATUSES).safeParse(formData.get("status"));
  if (!id.success || !status.success) return { error: "invalid" };

  const result = await setQuizStatus(id.data, status.data);
  if (!result.ok) return { error: result.reason };

  refresh();
  return { ok: true };
}

export async function deleteQuizAction(_prev, formData) {
  const id = idSchema.safeParse(formData.get("quizId"));
  if (!id.success) return { error: "invalid" };

  const result = await deleteQuiz(id.data);
  if (!result.ok) return { error: result.reason };

  refresh();
  redirect(`/dashboard/courses/${result.courseId}/quizzes`);
}

export async function addQuestionAction(_prev, formData) {
  const { values, question } = readQuestion(formData);
  const parsed = createQuestionSchema.safeParse({
    quizId: text(formData, "quizId"),
    question,
  });
  if (!parsed.success)
    return { error: "invalid", fields: quizFieldErrors(parsed.error), values };

  const result = await addQuestion(parsed.data);
  if (!result.ok) return { error: result.reason, values };

  refresh();
  // A fresh timestamp remounts the form empty.
  return { ok: true, savedAt: Date.now() };
}

export async function updateQuestionAction(_prev, formData) {
  const { values, question } = readQuestion(formData);
  const parsed = updateQuestionSchema.safeParse({
    questionId: text(formData, "questionId"),
    question,
  });
  if (!parsed.success)
    return { error: "invalid", fields: quizFieldErrors(parsed.error), values };

  const result = await updateQuestion(parsed.data);
  if (!result.ok) return { error: result.reason, values };

  refresh();
  return { ok: true, savedAt: Date.now() };
}

export async function deleteQuestionAction(questionId) {
  const id = idSchema.safeParse(questionId);
  if (!id.success) return { error: "invalid" };
  const result = await deleteQuestion(id.data);
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

export async function reorderQuestionsAction(quizId, orderedIds) {
  const parsed = z
    .object({ quizId: idSchema, orderedIds: z.array(idSchema).max(500) })
    .safeParse({ quizId, orderedIds });
  if (!parsed.success) return { error: "invalid" };
  const result = await reorderQuestions(
    parsed.data.quizId,
    parsed.data.orderedIds,
  );
  if (!result.ok) return { error: result.reason };
  refresh();
  return { ok: true };
}

export async function generateQuestionsAction(_prev, formData) {
  const parsed = generateSettingsSchema.safeParse({
    quizId: text(formData, "quizId"),
    materialIds: formData.getAll("materialIds"),
    count: text(formData, "count"),
    type: text(formData, "type"),
    difficulty: text(formData, "difficulty"),
  });
  if (!parsed.success) return { error: "invalid" };

  const result = await generateQuizQuestions(parsed.data);
  if (!result.ok) return { error: result.reason };

  refresh();
  return { ok: true, added: result.added, savedAt: Date.now() };
}

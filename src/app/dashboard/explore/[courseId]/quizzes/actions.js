"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { idSchema } from "@/lib/courses/validation";
import {
  cleanAnswers,
  startAttempt,
  submitAttempt,
} from "@/repositories/student-quiz-repository";
import { requestQuizFeedback } from "@/services/quiz-feedback-service";

/**
 * Student quiz Server Actions. Reachable by direct POST, so each one validates
 * its own input; the database functions re-read the session, check the
 * enrollment, time the attempt and grade it. redirect() throws, so it stays
 * after every error return.
 */

const MAX_ANSWERS_JSON = 200_000;

function quizPath(courseId, quizId) {
  return `/dashboard/explore/${courseId}/quizzes/${quizId}`;
}

function refresh(courseId, quizId) {
  revalidatePath(`/dashboard/explore/${courseId}`);
  revalidatePath(quizPath(courseId, quizId));
}

function readIds(formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  const quizId = idSchema.safeParse(formData.get("quizId"));
  if (!courseId.success || !quizId.success) return null;
  return { courseId: courseId.data, quizId: quizId.data };
}

/** Starts (or resumes) an attempt, then shows the questions. */
export async function startQuizAction(_prev, formData) {
  const ids = readIds(formData);
  if (!ids) return { error: "invalid" };
  const result = await startAttempt(ids.quizId);
  if (!result.ok) return { error: result.reason };
  refresh(ids.courseId, ids.quizId);
  redirect(quizPath(ids.courseId, ids.quizId));
}

/** Sends the answers for grading, then shows the result. */
export async function submitQuizAction(_prev, formData) {
  const ids = readIds(formData);
  const attemptId = idSchema.safeParse(formData.get("attemptId"));
  if (!ids || !attemptId.success) return { error: "invalid" };

  const raw = formData.get("answers");
  let parsed = {};
  if (typeof raw === "string" && raw.length <= MAX_ANSWERS_JSON) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { error: "invalid" };
    }
  }

  const result = await submitAttempt(attemptId.data, cleanAnswers(parsed));
  if (!result.ok) return { error: result.reason };
  await startFeedback(result.attemptId, formData.get("locale"));
  refresh(ids.courseId, ids.quizId);
  redirect(`${quizPath(ids.courseId, ids.quizId)}?attempt=${result.attemptId}`);
}

/**
 * FR81: AI feedback is generated after the response; the results page polls for it.
 * Never fails the submit: the grade is already saved.
 */
async function startFeedback(attemptId, locale) {
  try {
    await requestQuizFeedback({
      attemptId,
      locale: locale === "ar" ? "ar" : "en",
      schedule: (task) =>
        after(async () => {
          try {
            await task();
          } catch (error) {
            console.error("[quiz-feedback] background task failed:", error);
          }
        }),
    });
  } catch (error) {
    console.error("[quiz-feedback] could not start:", error);
  }
}

/** "Get AI feedback" / "Try again" on a results page (older attempts, or a failed run). */
export async function requestFeedbackAction(_prev, formData) {
  const ids = readIds(formData);
  const attemptId = idSchema.safeParse(formData.get("attemptId"));
  if (!ids || !attemptId.success) return { error: "invalid" };
  await startFeedback(attemptId.data, formData.get("locale"));
  refresh(ids.courseId, ids.quizId);
  return { ok: true };
}

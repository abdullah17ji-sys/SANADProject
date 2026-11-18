"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deleteFinalExam,
  deleteLessonQuiz,
  generateFinalExam,
  generateLessonQuiz,
  saveFinalExam,
  saveLessonQuiz,
} from "@/lib/studio/assessments/service";
import { toClientLesson } from "@/lib/studio/assessments/view-model";

/**
 * Server Actions of the Assessments tab. They are public POST endpoints: each validates its
 * arguments here, and the service re-reads the session and checks ownership under RLS.
 * Results are plain { ok, ... } | { ok: false, reason } objects for the client to render.
 */

const id = z.string().uuid();
// Shape-checked again (QuizSchema) by the service; this only bounds what we accept.
const quizInput = z.object({}).passthrough();

function refresh(projectId) {
  revalidatePath(`/dashboard/studio/${projectId}`, "layout");
}

function lessonResult(result) {
  if (!result.ok) return { ok: false, reason: result.reason };
  refresh(result.lesson.projectId);
  return { ok: true, lesson: toClientLesson(result.lesson) };
}

export async function generateLessonQuizAction(lessonId) {
  if (!id.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  return lessonResult(await generateLessonQuiz(lessonId));
}

export async function saveLessonQuizAction(lessonId, quiz) {
  if (!id.safeParse(lessonId).success || !quizInput.safeParse(quiz).success) {
    return { ok: false, reason: "invalid" };
  }
  return lessonResult(await saveLessonQuiz(lessonId, quiz));
}

export async function deleteLessonQuizAction(lessonId) {
  if (!id.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  return lessonResult(await deleteLessonQuiz(lessonId));
}

export async function generateFinalExamAction(projectId) {
  if (!id.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const result = await generateFinalExam(projectId);
  if (!result.ok) return { ok: false, reason: result.reason };
  refresh(projectId);
  return { ok: true, finalExam: result.finalExam };
}

export async function saveFinalExamAction(projectId, quiz) {
  if (!id.safeParse(projectId).success || !quizInput.safeParse(quiz).success) {
    return { ok: false, reason: "invalid" };
  }
  const result = await saveFinalExam(projectId, quiz);
  if (!result.ok) return { ok: false, reason: result.reason };
  refresh(projectId);
  return { ok: true, finalExam: result.finalExam };
}

export async function deleteFinalExamAction(projectId) {
  if (!id.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const result = await deleteFinalExam(projectId);
  if (!result.ok) return { ok: false, reason: result.reason };
  refresh(projectId);
  return { ok: true };
}

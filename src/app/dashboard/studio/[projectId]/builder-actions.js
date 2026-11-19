"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { addLesson, lessonPreview, removeLesson, suggestNextLesson } from "@/lib/studio/builder/service";
import { knownReason } from "@/lib/studio/brief/logic";

/**
 * Lesson-by-lesson builder Server Actions (project page + lesson workspace). Public POST
 * endpoints: each validates its input; the service re-reads the session and runs under RLS.
 */

const id = z.string().uuid();

export async function addLessonAction(projectId, input) {
  if (!id.safeParse(projectId).success || !input || typeof input !== "object") {
    return { ok: false, reason: "invalid" };
  }
  const result = await addLesson(projectId, input);
  if (!result.ok) return { ok: false, reason: knownReason(result.reason), detail: result.detail ?? null };
  revalidatePath(`/dashboard/studio/${projectId}`, "layout");
  return { ok: true, lessonId: result.lessonId };
}

export async function suggestLessonAction(projectId, hint = "") {
  if (!id.safeParse(projectId).success || typeof hint !== "string") return { ok: false, reason: "invalid" };
  const result = await suggestNextLesson(projectId, { hint });
  return result.ok ? result : { ok: false, reason: knownReason(result.reason) };
}

export async function removeLessonAction(projectId, lessonKey) {
  if (!id.safeParse(projectId).success || typeof lessonKey !== "string") return { ok: false, reason: "invalid" };
  const result = await removeLesson(projectId, lessonKey);
  if (!result.ok) return { ok: false, reason: knownReason(result.reason) };
  revalidatePath(`/dashboard/studio/${projectId}`, "layout");
  return { ok: true };
}

/** Data for a "preview as student" panel: kind "quiz" -> { quiz }, "video" -> { url }. */
export async function lessonPreviewAction(lessonId, kind) {
  if (!id.safeParse(lessonId).success || !["quiz", "video"].includes(kind)) return { ok: false, reason: "invalid" };
  const result = await lessonPreview(lessonId, kind);
  return result.ok ? result : { ok: false, reason: knownReason(result.reason) };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { generateStoryboard, saveStoryboard } from "@/lib/studio/storyboard/service";
import { storyboardStats } from "@/lib/studio/storyboard/model";

/**
 * Server Actions of the storyboard tab. Public POST endpoints: each validates its input and
 * the service re-reads the session and the lesson under RLS. Returns only what the UI renders.
 */

const idSchema = z.string().uuid();

function refresh(projectId) {
  revalidatePath(`/dashboard/studio/${projectId}`, "layout");
}

/** Shape a lesson for the client (no lesson content, no raw error details). */
function view(lesson) {
  return {
    id: lesson.id,
    storyboardStatus: lesson.storyboardStatus,
    storyboard: lesson.storyboard,
    updatedAt: lesson.updatedAt,
    ...storyboardStats(lesson.storyboard),
  };
}

export async function generateStoryboardAction(lessonId, options = {}) {
  if (!idSchema.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  const instruction =
    typeof options?.instruction === "string" ? options.instruction.slice(0, 2000) : undefined;
  const result = await generateStoryboard(lessonId, { instruction });
  if (!result.ok) {
    return {
      ok: false,
      reason: result.reason,
      ...(result.missing && { missing: result.missing }),
      ...(result.busy && { busy: true }),
    };
  }
  refresh(result.lesson.projectId);
  return { ok: true, polished: result.polished, lesson: view(result.lesson) };
}

export async function saveStoryboardAction(lessonId, storyboard) {
  if (!idSchema.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  const result = await saveStoryboard(lessonId, storyboard);
  if (!result.ok) {
    return {
      ok: false,
      reason: result.reason,
      ...(result.issues && { issues: result.issues }),
      ...(result.busy && { busy: true }),
    };
  }
  refresh(result.lesson.projectId);
  return { ok: true, savedAt: Date.now(), lesson: view(result.lesson) };
}

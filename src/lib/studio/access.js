import { z } from "zod";
import {
  getStudioLesson,
  getStudioProject,
  studioSession,
} from "@/repositories/studio-repository";

/**
 * Shared "load what the instructor asked for" checks for the AI Studio services.
 * Each returns { ok: true, ... } or { ok: false, reason } with reason
 * "invalid" (bad id), "unauthenticated" or "not_found" (missing, or not theirs under RLS).
 */

const idSchema = z.string().uuid();

export async function loadStudioProject(projectId) {
  if (!idSchema.safeParse(projectId).success)
    return { ok: false, reason: "invalid" };
  if (!(await studioSession())) return { ok: false, reason: "unauthenticated" };
  const project = await getStudioProject(projectId);
  if (!project) return { ok: false, reason: "not_found" };
  return { ok: true, project };
}

export async function loadStudioLesson(lessonId) {
  if (!idSchema.safeParse(lessonId).success)
    return { ok: false, reason: "invalid" };
  if (!(await studioSession())) return { ok: false, reason: "unauthenticated" };
  const lesson = await getStudioLesson(lessonId);
  if (!lesson) return { ok: false, reason: "not_found" };
  const project = await getStudioProject(lesson.projectId);
  if (!project) return { ok: false, reason: "not_found" };
  return { ok: true, lesson, project };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  generateSyllabus,
  regenerateSyllabusModule,
  saveSyllabus,
} from "@/lib/studio/syllabus/service";

/**
 * Server Actions of the Syllabus tab. They are public endpoints: each validates its own input
 * and the service re-reads the session and the project under RLS (instructor-only rows).
 * Results are plain serializable objects: { ok: true, ... } | { ok: false, reason }.
 */

const idSchema = z.string().uuid();

function refresh(projectId) {
  // The layout shows the stage badge, the lessons tab reads studio_lessons.
  revalidatePath(`/dashboard/studio/${projectId}`, "layout");
}

export async function generateSyllabusAction(projectId, feedback = "") {
  const id = idSchema.safeParse(projectId);
  const fb = z.string().max(2000).safeParse(feedback ?? "");
  if (!id.success || !fb.success) return { ok: false, reason: "invalid" };

  const result = await generateSyllabus(id.data, { feedback: fb.data });
  if (!result.ok) return { ok: false, reason: result.reason, detail: result.detail };
  refresh(id.data);
  return { ok: true, syllabus: result.syllabus, phases: result.phases, critique: result.critique };
}

export async function regenerateModuleAction(projectId, syllabus, moduleId, instruction = "") {
  const id = idSchema.safeParse(projectId);
  if (!id.success) return { ok: false, reason: "invalid" };
  const result = await regenerateSyllabusModule(id.data, { syllabus, moduleId, instruction });
  if (!result.ok) return { ok: false, reason: result.reason, detail: result.detail };
  return { ok: true, module: result.module };
}

export async function saveSyllabusAction(projectId, syllabus) {
  const id = idSchema.safeParse(projectId);
  if (!id.success) return { ok: false, reason: "invalid" };
  const result = await saveSyllabus(id.data, syllabus);
  if (!result.ok) return { ok: false, reason: result.reason, detail: result.detail };
  refresh(id.data);
  return { ok: true, syllabus: result.syllabus, lessonCount: result.lessonCount };
}

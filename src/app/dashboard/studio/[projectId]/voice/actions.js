"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  generateLessonNarration,
  listLessonNarration,
  listVoiceLibrary,
  saveVoiceSettings,
} from "@/lib/studio/voice/service";

/**
 * Server Actions of the AI Studio Voice tab. Public endpoints: each validates its input and
 * the service re-reads the session and runs under RLS (project ownership).
 * maxDuration for these is set on ./page.js.
 */

const id = z.string().uuid();

function refresh(projectId) {
  revalidatePath(`/dashboard/studio/${projectId}/voice`);
}

export async function loadVoicesAction({ refresh: force = false } = {}) {
  const result = await listVoiceLibrary({ refresh: Boolean(force) });
  if (!result.ok) return { ok: false, reason: result.reason, detail: result.detail ?? null };
  return { ok: true, voices: result.voices };
}

export async function saveVoiceAction(projectId, voice) {
  if (!id.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const result = await saveVoiceSettings(projectId, voice);
  if (!result.ok) return { ok: false, reason: result.reason };
  refresh(projectId);
  return { ok: true, voice: result.voice };
}

export async function generateNarrationAction(projectId, lessonId, { force = false } = {}) {
  if (!id.safeParse(projectId).success || !id.safeParse(lessonId).success) {
    return { ok: false, reason: "invalid" };
  }
  const result = await generateLessonNarration(lessonId, { force: force === true });
  refresh(projectId);
  if (!result.ok) return { ok: false, reason: result.reason, detail: result.detail ?? null };
  return { ok: true, generated: result.generated, skipped: result.skipped, failed: result.failed };
}

export async function lessonNarrationAction(lessonId) {
  if (!id.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  const result = await listLessonNarration(lessonId);
  if (!result.ok) return { ok: false, reason: result.reason };
  return { ok: true, media: result.media, scenes: result.scenes, summary: result.summary };
}

"use server";

import { z } from "zod";
import { generateLessonContent, saveLessonContent } from "@/lib/studio/lessons/service";

/**
 * Server Actions of the Lessons tab. They are public POST endpoints: every one validates its own
 * input and relies on the service, which re-reads the session and runs under RLS (plus the
 * instructor_id filter on the project, so another instructor's lesson is simply not_found).
 * The client merges the returned lesson into its own state, so no path revalidation is needed
 * per call (the bulk run would otherwise re-render the page once per lesson); the client calls
 * router.refresh() when it is done.
 *
 * maxDuration for these lives on the pages that use them (lessons/page.js, lessons/[lessonId]/page.js).
 */

const IdSchema = z.string().uuid();

function guard(lessonId) {
  return IdSchema.safeParse(lessonId).success ? null : { ok: false, reason: "invalid" };
}

/** @returns {Promise<{ ok: true, lesson: object } | { ok: false, reason: string }>} */
export async function generateLessonContentAction(lessonId, instruction = "") {
  const denied = guard(lessonId);
  if (denied) return denied;
  if (typeof instruction !== "string") return { ok: false, reason: "invalid" };
  return generateLessonContent(lessonId, { instruction });
}

/** @returns {Promise<{ ok: true, lesson: object } | { ok: false, reason: string, issues?: object[] }>} */
export async function saveLessonContentAction(lessonId, content) {
  const denied = guard(lessonId);
  if (denied) return denied;
  return saveLessonContent(lessonId, content);
}

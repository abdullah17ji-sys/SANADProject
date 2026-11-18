"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { publishProject } from "@/lib/studio/publish/service";

/**
 * Server Action of the Publish tab. Reachable by direct POST, so it validates its own input;
 * publishProject re-reads the session and runs everything under RLS (the project, the academy
 * and the course must all be the caller's).
 */

const inputSchema = z.object({
  projectId: z.string().uuid(),
  academyId: z.string().uuid().optional(),
  includeVideos: z.boolean(),
  includeText: z.boolean(),
  includeQuizzes: z.boolean(),
  includeFinalExam: z.boolean(),
  publishQuizzes: z.boolean(),
});

export async function publishProjectAction(input) {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { projectId, ...options } = parsed.data;

  let result;
  try {
    result = await publishProject(projectId, options);
  } catch (error) {
    console.error("[studio] publish action failed", error?.message);
    result = { ok: false, reason: "unknown" };
  }

  revalidatePath(`/dashboard/studio/${projectId}`, "layout");
  if (result.ok || result.courseId) revalidatePath("/dashboard/courses", "layout");
  return result.ok
    ? { ok: true, courseId: result.courseId, created: result.created, summary: result.summary }
    : { ok: false, reason: result.reason, detail: result.detail ?? null, courseId: result.courseId ?? null };
}

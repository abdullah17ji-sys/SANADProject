"use server";

import { revalidatePath } from "next/cache";
import { idSchema } from "@/lib/courses/validation";
import { sessionInputSchema } from "@/lib/live/sessions";
import {
  cancelSession,
  editSession,
  scheduleSession,
} from "@/services/live-session-service";

/** Instructor live-session Server Actions (FR29 – FR31). The service checks ownership. */

function readInput(formData) {
  return sessionInputSchema.safeParse({
    title: formData.get("title") ?? "",
    description: formData.get("description") ?? "",
    startsAt: formData.get("startsAt") ?? "",
    endsAt: formData.get("endsAt") ?? "",
  });
}

function refresh(courseId) {
  revalidatePath(`/dashboard/courses/${courseId}/live`);
  revalidatePath(`/dashboard/learning/${courseId}/live`);
}

export async function saveSessionAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  const sessionId = formData.get("sessionId");
  const input = readInput(formData);
  if (!courseId.success) return { error: "invalid" };
  if (!input.success) {
    const issue = input.error.issues.find(
      (i) => i.path[0] === "endsAt",
    )?.message;
    return {
      error:
        issue === "end_before_start" || issue === "bad_length"
          ? issue
          : "invalid",
    };
  }

  const result = sessionId
    ? idSchema.safeParse(sessionId).success
      ? await editSession(sessionId, input.data)
      : { ok: false, reason: "invalid" }
    : await scheduleSession(courseId.data, input.data);
  if (!result.ok) return { error: result.reason };
  refresh(courseId.data);
  return { ok: true, at: Date.now() };
}

export async function cancelSessionAction(courseId, sessionId) {
  if (
    !idSchema.safeParse(courseId).success ||
    !idSchema.safeParse(sessionId).success
  )
    return { error: "invalid" };
  const result = await cancelSession(sessionId);
  if (!result.ok) return { error: result.reason };
  refresh(courseId);
  return { ok: true };
}

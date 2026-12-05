"use server";

import { revalidatePath } from "next/cache";
import { idSchema } from "@/lib/courses/validation";
import {
  enroll,
  leave,
  setMaterialCompletion,
} from "@/repositories/learning-repository";
import { isInstructorAccount } from "@/repositories/academy-repository";

/**
 * Student Server Actions. Public endpoints by nature: they validate the id and
 * the repository re-reads the session; RLS decides whether it's allowed.
 */

function refresh(courseId) {
  revalidatePath("/dashboard/explore");
  revalidatePath(`/dashboard/explore/${courseId}`);
  revalidatePath("/dashboard/learning");
  revalidatePath(`/dashboard/learning/${courseId}`);
  revalidatePath("/a/[slug]/courses/[courseId]", "page");
}

export async function enrollAction(_prev, formData) {
  const id = idSchema.safeParse(formData.get("courseId"));
  if (!id.success) return { error: "invalid" };
  // Instructor accounts don't join courses as students.
  if (await isInstructorAccount()) return { error: "instructor" };
  const result = await enroll(id.data);
  if (!result.ok) return { error: result.reason };
  refresh(id.data);
  return { ok: true };
}

export async function leaveAction(_prev, formData) {
  const id = idSchema.safeParse(formData.get("courseId"));
  if (!id.success) return { error: "invalid" };
  const result = await leave(id.data);
  if (!result.ok) return { error: result.reason };
  refresh(id.data);
  return { ok: true };
}

/** Marks one material done / not done. `completed` arrives as the string "true" / "false". */
export async function materialCompletionAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  const materialId = idSchema.safeParse(formData.get("materialId"));
  if (!courseId.success || !materialId.success) return { error: "invalid" };
  const result = await setMaterialCompletion(
    materialId.data,
    formData.get("completed") === "true",
  );
  if (!result.ok) return { error: result.reason };
  refresh(courseId.data);
  return { ok: true, percent: result.percent };
}

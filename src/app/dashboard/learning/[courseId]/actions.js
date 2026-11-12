"use server";

import { revalidatePath } from "next/cache";
import { idSchema } from "@/lib/courses/validation";
import { setMaterialCompletion } from "@/repositories/learning-repository";

/** Marks one material done / not done and revalidates the learning content page. */
export async function materialCompletionAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  const materialId = idSchema.safeParse(formData.get("materialId"));
  if (!courseId.success || !materialId.success) return { error: "invalid" };

  const result = await setMaterialCompletion(
    materialId.data,
    formData.get("completed") === "true",
  );
  if (!result.ok) return { error: result.reason };

  revalidatePath(`/dashboard/learning/${courseId.data}`);
  revalidatePath("/dashboard/learning");
  // TODO: RLS — this action relies on RLS (set_material_completion checks enrollment server-side)
  return { ok: true, percent: result.percent };
}

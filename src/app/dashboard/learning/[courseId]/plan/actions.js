"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { idSchema } from "@/lib/courses/validation";
import { planSettingsSchema } from "@/lib/study-plan/schedule";
import { buildStudyPlan, toggleStudyTask } from "@/services/study-plan-service";

/** Study plan Server Actions (FR56 / FR83). Each validates its input; the service checks access. */

function planPath(courseId) {
  return `/dashboard/learning/${courseId}/plan`;
}

/** Builds or rebuilds the plan (the AI tips take a few seconds). */
export async function buildPlanAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  const target = formData.get("targetDate");
  const settings = planSettingsSchema.safeParse({
    hoursPerWeek: formData.get("hoursPerWeek"),
    studyDays: [...new Set(formData.getAll("studyDays"))],
    targetDate: typeof target === "string" && target ? target : null,
  });
  if (!courseId.success || !settings.success) return { error: "invalid" };

  const result = await buildStudyPlan({
    courseId: courseId.data,
    settings: settings.data,
    locale: formData.get("locale") === "ar" ? "ar" : "en",
  });
  if (!result.ok) return { error: result.reason };
  revalidatePath(planPath(courseId.data));
  return { ok: true, withTips: result.withTips };
}

const toggleSchema = z.object({
  courseId: idSchema,
  taskId: idSchema,
  done: z.boolean(),
});

export async function toggleTaskAction(input) {
  const parsed = toggleSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid" };
  const result = await toggleStudyTask(parsed.data);
  if (!result.ok) return { error: result.reason };
  revalidatePath(planPath(parsed.data.courseId));
  return { ok: true };
}

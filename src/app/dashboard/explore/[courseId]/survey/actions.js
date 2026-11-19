"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { checkSurveyAnswers, idSchema } from "@/lib/surveys/validation";
import {
  getCourseSurvey,
  submitSurvey,
} from "@/repositories/student-survey-repository";

/**
 * Student survey Server Action. Reachable by direct POST, so it re-reads the
 * survey and checks the answers itself; the database checks the enrollment,
 * completion, the answers again and "once per enrollment".
 */

const MAX_ANSWERS_JSON = 100_000;

export async function submitSurveyAction(_prev, formData) {
  const courseId = idSchema.safeParse(formData.get("courseId"));
  if (!courseId.success) return { error: "invalid" };

  const raw = formData.get("answers");
  let parsed = {};
  if (typeof raw === "string" && raw.length <= MAX_ANSWERS_JSON) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { error: "invalid" };
    }
  }

  const survey = await getCourseSurvey(courseId.data);
  if (!survey) return { error: "not_found" };
  // The instructor's questions plus the fixed platform section (UC23).
  const { answers, errors } = checkSurveyAnswers(
    [...survey.questions, ...survey.platformQuestions],
    parsed,
  );
  if (Object.keys(errors).length) return { error: "invalid_answers", errors };

  const result = await submitSurvey(courseId.data, answers);
  if (!result.ok) return { error: result.reason };

  revalidatePath(`/dashboard/explore/${courseId.data}`);
  revalidatePath(`/dashboard/explore/${courseId.data}/survey`);
  redirect(`/dashboard/explore/${courseId.data}/survey`);
}

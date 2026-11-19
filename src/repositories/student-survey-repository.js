import { createClient as createServerSupabase } from "@/lib/supabase/server";

/**
 * Data access for the course survey, STUDENT side (FR58, use case UC23).
 *
 * Reads run under the caller's session (RLS shows published surveys of
 * courses they're in, and only their own response). The one write goes
 * through submit_course_survey(), which checks the enrollment, full material
 * completion, the answers, and that it's the first submission.
 */

async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

export function studentSurveyFailure(error) {
  switch (error?.code) {
    case "42501":
      return { ok: false, reason: "not_enrolled" };
    case "P0002":
      return { ok: false, reason: "not_found" };
    case "SV002":
      return { ok: false, reason: "not_completed" };
    case "SV003":
      return { ok: false, reason: "already_submitted" };
    case "SV004":
      return { ok: false, reason: "invalid_answers" };
    default:
      return { ok: false, reason: "unknown" };
  }
}

/**
 * The published survey of a course the caller is enrolled in, or null.
 * `completed` = all materials done (a course without materials counts as done),
 * the same rule the database uses before accepting a submission.
 */
export async function getCourseSurvey(courseId) {
  const s = await session();
  if (!s) return null;

  const { data: survey, error } = await s.supabase
    .from("surveys")
    .select("id, is_required, status")
    .eq("course_id", courseId)
    .eq("status", "published")
    .maybeSingle();
  if (error || !survey) return null;

  const [
    { data: questions },
    { data: platform },
    { data: response },
    { data: progress },
    { count },
  ] = await Promise.all([
    s.supabase
      .from("survey_questions")
      .select("id, type, text, options, order")
      .eq("survey_id", survey.id)
      .order("order", { ascending: true }),
    // UC23: the fixed platform section every course survey ends with.
    s.supabase
      .from("platform_survey_questions")
      .select("id, type, text_en, text_ar, options")
      .eq("active", true)
      .order("order", { ascending: true }),
    s.supabase
      .from("survey_responses")
      .select("submitted_at")
      .eq("survey_id", survey.id)
      .maybeSingle(),
    s.supabase
      .from("progress")
      .select("progress_percent")
      .eq("course_id", courseId)
      .eq("student_id", s.user.id)
      .maybeSingle(),
    s.supabase
      .from("course_materials")
      .select("id", { count: "exact", head: true })
      .eq("course_id", courseId),
  ]);

  const list = (questions ?? []).map((q) => ({
    id: q.id,
    type: q.type,
    text: q.text,
    options: Array.isArray(q.options) ? q.options : [],
  }));
  if (list.length === 0) return null;

  return {
    id: survey.id,
    courseId,
    isRequired: Boolean(survey.is_required),
    questions: list,
    platformQuestions: (platform ?? []).map((q) => ({
      id: q.id,
      type: q.type,
      textEn: q.text_en,
      textAr: q.text_ar,
      options: Array.isArray(q.options) ? q.options : [],
    })),
    submittedAt: response?.submitted_at ?? null,
    completed: !count || Number(progress?.progress_percent) >= 100,
  };
}

/** answers = { questionId: 1..5 | option | text }, already checked by the action. */
export async function submitSurvey(courseId, answers) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase.rpc("submit_course_survey", {
    p_course_id: courseId,
    p_answers: answers,
  });
  if (error) return studentSurveyFailure(error);
  return { ok: true, submittedAt: data };
}

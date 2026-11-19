import { createClient as createServerSupabase } from "@/lib/supabase/server";

/**
 * Data access for the course survey, INSTRUCTOR side (FR37–FR40).
 *
 * Same rules as quiz-repository.js: every query runs under the CALLER'S
 * session so RLS is the real boundary, and the explicit ownership filters keep
 * the view correct. Never use the admin client here.
 *
 * Instructors never read survey_responses (anonymity, FR79). Results come from
 * get_survey_results(), which returns totals only, and nothing but the count
 * until there are 5 responses (NFR11).
 *
 * Every mutator returns { ok: true, ... } or { ok: false, reason }.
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

export function surveyFailure(error) {
  if (!error) return { ok: false, reason: "unknown" };
  if (error.code === "SV001") return { ok: false, reason: "locked" };
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "23514" || error.code === "22P02")
    return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unknown" };
}

/** The caller's course survey row, or null (no survey / not your course). */
async function ownSurveyRow(s, courseId) {
  const { data, error } = await s.supabase
    .from("surveys")
    .select("id, course_id, status, is_required, courses!inner(instructor_id)")
    .eq("course_id", courseId)
    .eq("courses.instructor_id", s.user.id)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

async function ownsCourse(s, courseId) {
  const { data } = await s.supabase
    .from("courses")
    .select("id")
    .eq("id", courseId)
    .eq("instructor_id", s.user.id)
    .maybeSingle();
  return Boolean(data);
}

function mapQuestion(row) {
  return {
    id: row.id,
    type: row.type,
    text: row.text,
    options: Array.isArray(row.options) ? row.options : [],
    order: row.order,
  };
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function mapStats(q) {
  return {
    id: q.id,
    type: q.type,
    options: Array.isArray(q.options) ? q.options : [],
    answered: toNumber(q.answered),
    average: q.average == null ? null : toNumber(q.average),
    distribution: Array.isArray(q.distribution)
      ? q.distribution.map(toNumber)
      : [],
    counts: Array.isArray(q.counts) ? q.counts.map(toNumber) : [],
    texts: Array.isArray(q.texts) ? q.texts.map(String) : [],
  };
}

/** get_survey_results() payload -> UI shape. */
export function mapResults(data) {
  const questions = Array.isArray(data?.questions)
    ? data.questions.map((q) => ({ ...mapStats(q), text: q.text }))
    : null;
  // The fixed platform section (UC23), worded by Sanad in both languages.
  const platformQuestions = Array.isArray(data?.platform_questions)
    ? data.platform_questions.map((q) => ({
        ...mapStats(q),
        textEn: q.text_en,
        textAr: q.text_ar,
      }))
    : null;
  return {
    responseCount: toNumber(data?.response_count),
    minResponses: toNumber(data?.min_responses) || 5,
    questions,
    platformQuestions,
  };
}

/**
 * The course survey with its questions and results.
 * null = not your course. { survey: null } = no survey yet.
 */
export async function getSurvey(courseId) {
  const s = await session();
  if (!s) return null;
  if (!(await ownsCourse(s, courseId))) return null;

  const row = await ownSurveyRow(s, courseId);
  if (!row) return { survey: null };

  const [{ data: questions, error }, { data: results }] = await Promise.all([
    s.supabase
      .from("survey_questions")
      .select("id, type, text, options, order")
      .eq("survey_id", row.id)
      .order("order", { ascending: true }),
    s.supabase.rpc("get_survey_results", { p_course_id: courseId }),
  ]);
  if (error) return null;

  const mapped = mapResults(results);
  return {
    survey: {
      id: row.id,
      courseId: row.course_id,
      status: row.status,
      isRequired: Boolean(row.is_required),
      questions: (questions ?? []).map(mapQuestion),
      // Questions can't change once anyone answered.
      locked: mapped.responseCount > 0,
      results: mapped,
    },
  };
}

export async function createSurvey(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await ownsCourse(s, courseId)))
    return { ok: false, reason: "not_found" };

  const { error } = await s.supabase
    .from("surveys")
    .insert({ course_id: courseId });
  if (error && error.code !== "23505") return surveyFailure(error); // 23505: already exists
  return { ok: true };
}

export async function setSurveyRequired(courseId, isRequired) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = await ownSurveyRow(s, courseId);
  if (!row) return { ok: false, reason: "not_found" };
  const { error } = await s.supabase
    .from("surveys")
    .update({ is_required: Boolean(isRequired) })
    .eq("id", row.id);
  if (error) return surveyFailure(error);
  return { ok: true };
}

export async function setSurveyStatus(courseId, status) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = await ownSurveyRow(s, courseId);
  if (!row) return { ok: false, reason: "not_found" };

  if (status === "published") {
    const { count, error } = await s.supabase
      .from("survey_questions")
      .select("id", { count: "exact", head: true })
      .eq("survey_id", row.id);
    if (error) return surveyFailure(error);
    if (!count) return { ok: false, reason: "no_questions" };
  }

  const { error } = await s.supabase
    .from("surveys")
    .update({ status })
    .eq("id", row.id);
  if (error) return surveyFailure(error);
  return { ok: true };
}

function questionRow(q) {
  return {
    type: q.type,
    text: q.text,
    options: q.type === "multiple_choice" ? q.options : [],
  };
}

export async function addQuestion({ courseId, question }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = await ownSurveyRow(s, courseId);
  if (!row) return { ok: false, reason: "not_found" };

  const { data: last } = await s.supabase
    .from("survey_questions")
    .select("order")
    .eq("survey_id", row.id)
    .order("order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await s.supabase.from("survey_questions").insert({
    survey_id: row.id,
    ...questionRow(question),
    order: last ? Number(last.order) + 1 : 0,
  });
  if (error) return surveyFailure(error);
  return { ok: true };
}

export async function updateQuestion({ questionId, question }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("survey_questions")
    .update(questionRow(question))
    .eq("id", questionId)
    .select("id");
  if (error) return surveyFailure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

export async function deleteQuestion(questionId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("survey_questions")
    .delete()
    .eq("id", questionId)
    .select("id");
  if (error) return surveyFailure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

export async function reorderQuestions(courseId, orderedIds) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = await ownSurveyRow(s, courseId);
  if (!row) return { ok: false, reason: "not_found" };

  const { data: rows, error } = await s.supabase
    .from("survey_questions")
    .select("id")
    .eq("survey_id", row.id);
  if (error) return surveyFailure(error);

  const current = new Set((rows ?? []).map((r) => r.id));
  const wanted = new Set(orderedIds);
  if (
    current.size !== wanted.size ||
    orderedIds.length !== wanted.size ||
    [...current].some((id) => !wanted.has(id))
  ) {
    return { ok: false, reason: "stale" };
  }

  for (let i = 0; i < orderedIds.length; i++) {
    const { error: upError } = await s.supabase
      .from("survey_questions")
      .update({ order: i })
      .eq("id", orderedIds[i])
      .eq("survey_id", row.id);
    if (upError) return surveyFailure(upError);
  }
  return { ok: true };
}

/* ------------------------------------------- FR88 open-answer summaries */

/** The stored AI summary of one question's open answers in one language, or null. */
export async function getAnswerSummary({ surveyId, questionId, language }) {
  const s = await session();
  if (!s) return null;
  const { data, error } = await s.supabase
    .from("survey_answer_summaries")
    .select("response_count, summary, themes")
    .eq("survey_id", surveyId)
    .eq("question_id", questionId)
    .eq("language", language)
    .maybeSingle();
  if (error || !data) return null;
  return {
    responseCount: toNumber(data.response_count),
    summary: data.summary,
    themes: Array.isArray(data.themes) ? data.themes : [],
  };
}

/** Stores (or replaces) that summary. RLS: only the course owner may write it. */
export async function saveAnswerSummary({
  surveyId,
  questionId,
  language,
  responseCount,
  summary,
  themes,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { error } = await s.supabase.from("survey_answer_summaries").upsert(
    {
      survey_id: surveyId,
      question_id: questionId,
      language,
      response_count: responseCount,
      summary,
      themes,
      created_at: new Date().toISOString(),
    },
    { onConflict: "survey_id,question_id,language" },
  );
  if (error) return surveyFailure(error);
  return { ok: true };
}

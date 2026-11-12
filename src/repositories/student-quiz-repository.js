import { createClient as createServerSupabase } from "@/lib/supabase/server";

/**
 * Data access for STUDENTS taking quizzes (FR54 access quizzes, FR55 submit quiz).
 *
 * Students never read quiz_questions directly (that would expose
 * correct_answer). Everything goes through database functions that run under
 * the caller's session:
 *   - list_course_quizzes_for_student: published quizzes + the caller's results
 *   - get_quiz_for_student: quiz details + the attempt in progress, questions WITHOUT answers
 *   - start_quiz_attempt / submit_quiz_attempt: the server times and grades
 * The student id always comes from the session, never from the client.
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

/** Database error code -> reason the UI can explain. */
export function quizFailure(error) {
  switch (error?.code) {
    case "42501":
      return { ok: false, reason: "not_enrolled" };
    case "P0002":
      return { ok: false, reason: "not_found" };
    case "SQ001":
      return { ok: false, reason: "time_up" };
    case "SQ002":
      return { ok: false, reason: "already_submitted" };
    case "SQ003":
      return { ok: false, reason: "no_questions" };
    default:
      return { ok: false, reason: "unknown" };
  }
}

/** A numeric score (may arrive as a string) as a whole 0–100 number, or null. */
export function toScore(value) {
  if (value == null || value === "") return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, n));
}

/** Published quizzes of a course the caller is enrolled in, with their own results. */
export async function listCourseQuizzes(courseId) {
  const s = await session();
  if (!s) return [];
  const { data, error } = await s.supabase.rpc(
    "list_course_quizzes_for_student",
    { p_course_id: courseId },
  );
  if (error || !Array.isArray(data)) return [];
  return data.map((q) => ({
    id: q.id,
    title: q.title,
    durationMinutes: q.duration_minutes ?? null,
    questionCount: Number(q.question_count) || 0,
    attemptCount: Number(q.attempt_count) || 0,
    bestScore: toScore(q.best_score),
    lastScore: toScore(q.last_score),
    lastSubmittedAt: q.last_submitted_at ?? null,
  }));
}

/**
 * The quiz page: details, the attempt in progress (with questions, no
 * answers) and the caller's submitted attempts, newest first.
 * null = not found / not published / not enrolled.
 */
export async function getQuizForStudent(quizId) {
  const s = await session();
  if (!s) return null;

  const [{ data, error }, { data: attempts }] = await Promise.all([
    s.supabase.rpc("get_quiz_for_student", { p_quiz_id: quizId }),
    s.supabase
      .from("quiz_attempts")
      .select("id, score, submitted_at")
      .eq("quiz_id", quizId)
      .eq("student_id", s.user.id)
      .not("submitted_at", "is", null)
      .order("submitted_at", { ascending: false }),
  ]);
  if (error || !data?.quiz) return null;

  const open = data.open_attempt;
  return {
    id: data.quiz.id,
    courseId: data.quiz.course_id,
    title: data.quiz.title,
    durationMinutes: data.quiz.duration_minutes ?? null,
    questionCount: Number(data.quiz.question_count) || 0,
    serverNow: data.now ?? null,
    openAttempt: open
      ? {
          id: open.id,
          startedAt: open.started_at,
          deadline: open.deadline ?? null,
          questions: (Array.isArray(open.questions) ? open.questions : []).map(
            (q) => ({
              id: q.id,
              text: q.text,
              type: q.type,
              options: Array.isArray(q.options) ? q.options : [],
            }),
          ),
        }
      : null,
    attempts: (attempts ?? []).map((a) => ({
      id: a.id,
      score: toScore(a.score),
      submittedAt: a.submitted_at,
    })),
  };
}

/** One of the caller's SUBMITTED attempts with the graded answers. null = not theirs / not submitted. */
export async function getAttemptResult(attemptId) {
  const s = await session();
  if (!s) return null;
  const { data, error } = await s.supabase
    .from("quiz_attempts")
    .select(
      "id, quiz_id, score, answers, submitted_at, ai_feedback_status, ai_feedback_json",
    )
    .eq("id", attemptId)
    .eq("student_id", s.user.id)
    .not("submitted_at", "is", null)
    .maybeSingle();
  if (error || !data) return null;

  const items = (Array.isArray(data.answers) ? data.answers : []).map((a) => ({
    questionId: a.question_id,
    text: a.question_text ?? "",
    type: a.type,
    options: Array.isArray(a.options) ? a.options : [],
    answer: a.answer ?? null,
    correctAnswer: a.correct_answer ?? "",
    isCorrect: a.is_correct === true,
  }));
  return {
    id: data.id,
    quizId: data.quiz_id,
    score: toScore(data.score),
    submittedAt: data.submitted_at,
    correctCount: items.filter((i) => i.isCorrect).length,
    total: items.length,
    items,
    // FR82: null (never requested) | pending | ready | failed
    feedbackStatus: data.ai_feedback_status ?? null,
    feedback:
      data.ai_feedback_status === "ready" && data.ai_feedback_json
        ? data.ai_feedback_json
        : null,
  };
}

/** Starts the caller's attempt, or returns the one already in progress. */
export async function startAttempt(quizId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase.rpc("start_quiz_attempt", {
    p_quiz_id: quizId,
  });
  if (error) return quizFailure(error);
  return { ok: true, attemptId: data };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * { questionId: answer } with only uuid keys and non-empty string answers
 * (trimmed, max 500 characters, max 200 answers). The database ignores ids
 * that aren't questions of this quiz.
 */
export function cleanAnswers(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw).slice(0, 200)) {
    if (!UUID.test(id) || typeof value !== "string") continue;
    const answer = value.trim().slice(0, 500);
    if (answer) out[id] = answer;
  }
  return out;
}

/** Grades the caller's attempt on the server. `answers` = { questionId: answer }. */
export async function submitAttempt(attemptId, answers) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase.rpc("submit_quiz_attempt", {
    p_attempt_id: attemptId,
    p_answers: answers,
  });
  if (error) return quizFailure(error);
  return {
    ok: true,
    attemptId: data?.attempt_id ?? attemptId,
    score: toScore(data?.score),
  };
}

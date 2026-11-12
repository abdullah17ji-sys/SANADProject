import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Server-side writes for AI quiz feedback (FR79 – FR82). Students can only READ their
 * attempts, so the feedback is written with the service role. Every function takes the
 * student id that the caller already authorized, and filters by it.
 */

const PENDING_STALE_MS = 3 * 60 * 1000;

/** The submitted attempt with its graded snapshot, the quiz, and each question's difficulty. */
export async function loadAttemptForFeedback(attemptId, studentId) {
  const admin = createAdminClient();
  const { data: attempt, error } = await admin
    .from("quiz_attempts")
    .select(
      "id, quiz_id, student_id, answers, score, submitted_at, ai_feedback_status, ai_feedback_at, quizzes(id, title, course_id)",
    )
    .eq("id", attemptId)
    .eq("student_id", studentId)
    .not("submitted_at", "is", null)
    .maybeSingle();
  if (error || !attempt?.quizzes) return { ok: false, reason: "not_found" };

  const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
  const ids = answers.map((a) => a.question_id).filter(Boolean);
  const { data: questions } = ids.length
    ? await admin.from("quiz_questions").select("id, difficulty").in("id", ids)
    : { data: [] };
  const difficulty = new Map(
    (questions ?? []).map((q) => [q.id, q.difficulty]),
  );

  return {
    ok: true,
    attempt: {
      id: attempt.id,
      status: attempt.ai_feedback_status,
      statusAt: attempt.ai_feedback_at,
      quiz: {
        id: attempt.quizzes.id,
        title: attempt.quizzes.title,
        courseId: attempt.quizzes.course_id,
      },
      items: answers.map((a) => ({
        questionId: a.question_id,
        text: a.question_text ?? "",
        type: a.type,
        answer: a.answer ?? null,
        correctAnswer: a.correct_answer ?? "",
        isCorrect: a.is_correct === true,
        difficulty: difficulty.get(a.question_id) ?? null,
      })),
    },
  };
}

/**
 * Marks the attempt "pending" unless feedback is ready or another request is already
 * working on it. Returns claimed: true when the caller should generate.
 */
export async function claimFeedback(attemptId, studentId, now = Date.now()) {
  const admin = createAdminClient();
  const { data: current } = await admin
    .from("quiz_attempts")
    .select("ai_feedback_status, ai_feedback_at")
    .eq("id", attemptId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (!current) return { ok: false, reason: "not_found" };
  if (current.ai_feedback_status === "ready")
    return { ok: true, claimed: false };
  if (
    current.ai_feedback_status === "pending" &&
    current.ai_feedback_at &&
    now - new Date(current.ai_feedback_at).getTime() < PENDING_STALE_MS
  )
    return { ok: true, claimed: false };

  let query = admin
    .from("quiz_attempts")
    .update({
      ai_feedback_status: "pending",
      ai_feedback_at: new Date(now).toISOString(),
    })
    .eq("id", attemptId)
    .eq("student_id", studentId);
  // Only if nobody changed it since we read it.
  query = current.ai_feedback_at
    ? query.eq("ai_feedback_at", current.ai_feedback_at)
    : query.is("ai_feedback_at", null);
  const { data, error } = await query.select("id");
  if (error || !data?.length) return { ok: true, claimed: false };
  return { ok: true, claimed: true };
}

export async function saveFeedback(attemptId, studentId, feedback) {
  const admin = createAdminClient();
  const { error } = await admin
    .from("quiz_attempts")
    .update({
      ai_feedback_status: "ready",
      ai_feedback_json: feedback,
      ai_feedback: feedback.summary,
      weak_areas: feedback.weakAreas.map((w) => ({
        topic: w.topic,
        advice: w.advice,
        questions: w.questions,
        materialId: w.source?.materialId ?? null,
        page: w.source?.page ?? null,
      })),
      ai_feedback_at: new Date().toISOString(),
    })
    .eq("id", attemptId)
    .eq("student_id", studentId);
  return error ? { ok: false, reason: "unknown" } : { ok: true };
}

export async function failFeedback(attemptId, studentId) {
  const admin = createAdminClient();
  await admin
    .from("quiz_attempts")
    .update({
      ai_feedback_status: "failed",
      ai_feedback_at: new Date().toISOString(),
    })
    .eq("id", attemptId)
    .eq("student_id", studentId);
}

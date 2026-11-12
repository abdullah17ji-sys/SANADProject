import { createClient as createServerSupabase } from "@/lib/supabase/server";

/**
 * Data access for quiz authoring and the course students list.
 *
 * Same rules as course-repository.js: every query runs under the CALLER'S
 * session so RLS is the real boundary, and the explicit ownership filters
 * (`courses.instructor_id`) keep the instructor view correct. Never use the
 * admin client here.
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

function failure(error) {
  if (!error) return { ok: false, reason: "unknown" };
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "23514" || error.code === "22P02")
    return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unknown" };
}

/** True when the course exists and belongs to the caller. */
async function ownsCourse(s, courseId) {
  const { data } = await s.supabase
    .from("courses")
    .select("id")
    .eq("id", courseId)
    .eq("instructor_id", s.user.id)
    .maybeSingle();
  return Boolean(data);
}

/** The quiz row (with its course id) when it belongs to one of the caller's courses, else null. */
async function ownQuizRow(s, quizId) {
  const { data, error } = await s.supabase
    .from("quizzes")
    .select(
      "id, course_id, title, status, duration_minutes, is_ai_generated, created_at, courses!inner(instructor_id)",
    )
    .eq("id", quizId)
    .eq("courses.instructor_id", s.user.id)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

function mapQuiz(row) {
  return {
    id: row.id,
    courseId: row.course_id,
    title: row.title,
    status: row.status,
    durationMinutes: row.duration_minutes,
    isAiGenerated: Boolean(row.is_ai_generated),
    createdAt: row.created_at,
  };
}

function mapQuestion(row) {
  return {
    id: row.id,
    type: row.type,
    difficulty: row.difficulty,
    text: row.question_text,
    options: Array.isArray(row.options) ? row.options : [],
    answer: row.correct_answer,
    order: row.order,
  };
}

/* -------------------------------------------------------------------- quizzes */

export async function listQuizzes(courseId) {
  const s = await session();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("quizzes")
    .select(
      "id, course_id, title, status, duration_minutes, is_ai_generated, created_at, " +
        "quiz_questions(count), courses!inner(instructor_id)",
    )
    .eq("course_id", courseId)
    .eq("courses.instructor_id", s.user.id)
    .order("created_at", { ascending: false });
  if (error) return [];
  return (data ?? []).map((q) => ({
    ...mapQuiz(q),
    questionCount: q.quiz_questions?.[0]?.count ?? 0,
  }));
}

/** One quiz with its questions in order. null = not found / not yours. */
export async function getQuiz(quizId) {
  const s = await session();
  if (!s) return null;
  const row = await ownQuizRow(s, quizId);
  if (!row) return null;

  const { data: questions, error } = await s.supabase
    .from("quiz_questions")
    .select(
      "id, question_text, options, correct_answer, order, type, difficulty",
    )
    .eq("quiz_id", quizId)
    .order("order", { ascending: true });
  if (error) return null;
  return { ...mapQuiz(row), questions: (questions ?? []).map(mapQuestion) };
}

export async function createQuiz({ courseId, title, duration }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await ownsCourse(s, courseId)))
    return { ok: false, reason: "not_found" };
  const { data, error } = await s.supabase
    .from("quizzes")
    .insert({ course_id: courseId, title, duration_minutes: duration })
    .select("id")
    .single();
  if (error) return failure(error);
  return { ok: true, id: data.id };
}

export async function updateQuiz({ quizId, title, duration }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await ownQuizRow(s, quizId))) return { ok: false, reason: "not_found" };
  const { data, error } = await s.supabase
    .from("quizzes")
    .update({ title, duration_minutes: duration })
    .eq("id", quizId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

export async function markQuizAiGenerated(quizId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await ownQuizRow(s, quizId))) return { ok: false, reason: "not_found" };
  const { error } = await s.supabase
    .from("quizzes")
    .update({ is_ai_generated: true })
    .eq("id", quizId);
  if (error) return failure(error);
  return { ok: true };
}

/** Publishing needs at least one question, so students never open an empty quiz. */
export async function setQuizStatus(quizId, status) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await ownQuizRow(s, quizId))) return { ok: false, reason: "not_found" };

  if (status === "published") {
    const { count, error: countError } = await s.supabase
      .from("quiz_questions")
      .select("id", { count: "exact", head: true })
      .eq("quiz_id", quizId);
    if (countError) return failure(countError);
    if (!count) return { ok: false, reason: "no_questions" };
  }

  const { data, error } = await s.supabase
    .from("quizzes")
    .update({ status })
    .eq("id", quizId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

export async function deleteQuiz(quizId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = await ownQuizRow(s, quizId);
  if (!row) return { ok: false, reason: "not_found" };
  const { data, error } = await s.supabase
    .from("quizzes")
    .delete()
    .eq("id", quizId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true, courseId: row.course_id };
}

/* ------------------------------------------------------------------ questions */

function questionRow(q) {
  return {
    type: q.type,
    difficulty: q.difficulty,
    question_text: q.text,
    options: q.type === "mcq" ? q.options : null,
    correct_answer: q.answer,
  };
}

export async function addQuestion({ quizId, question }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await ownQuizRow(s, quizId))) return { ok: false, reason: "not_found" };

  const { data: last } = await s.supabase
    .from("quiz_questions")
    .select("order")
    .eq("quiz_id", quizId)
    .order("order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await s.supabase
    .from("quiz_questions")
    .insert({
      quiz_id: quizId,
      order: (last?.order ?? -1) + 1,
      ...questionRow(question),
    })
    .select("id")
    .single();
  if (error) return failure(error);
  return { ok: true, id: data.id };
}

/** The question's quiz id when the question belongs to one of the caller's quizzes, else null. */
async function ownQuestionQuizId(s, questionId) {
  const { data, error } = await s.supabase
    .from("quiz_questions")
    .select("quiz_id, quizzes!inner(courses!inner(instructor_id))")
    .eq("id", questionId)
    .eq("quizzes.courses.instructor_id", s.user.id)
    .maybeSingle();
  if (error || !data) return null;
  return data.quiz_id;
}

export async function updateQuestion({ questionId, question }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await ownQuestionQuizId(s, questionId)))
    return { ok: false, reason: "not_found" };
  const { data, error } = await s.supabase
    .from("quiz_questions")
    .update(questionRow(question))
    .eq("id", questionId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

export async function deleteQuestion(questionId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const quizId = await ownQuestionQuizId(s, questionId);
  if (!quizId) return { ok: false, reason: "not_found" };
  const { data, error } = await s.supabase
    .from("quiz_questions")
    .delete()
    .eq("id", questionId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };

  // A published quiz must never end up empty.
  const { count } = await s.supabase
    .from("quiz_questions")
    .select("id", { count: "exact", head: true })
    .eq("quiz_id", quizId);
  if (!count)
    await s.supabase
      .from("quizzes")
      .update({ status: "draft" })
      .eq("id", quizId);
  return { ok: true };
}

export async function reorderQuestions(quizId, orderedIds) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await ownQuizRow(s, quizId))) return { ok: false, reason: "not_found" };

  const { data: rows, error } = await s.supabase
    .from("quiz_questions")
    .select("id")
    .eq("quiz_id", quizId);
  if (error) return failure(error);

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
      .from("quiz_questions")
      .update({ order: i })
      .eq("id", orderedIds[i])
      .eq("quiz_id", quizId);
    if (upError) return failure(upError);
  }
  return { ok: true };
}

/* ------------------------------------------------------------------- students */

/**
 * Everyone enrolled in one of the caller's courses, with progress and quiz
 * results. RLS lets the instructor read these rows for their own courses only.
 */
export async function listCourseStudents(courseId) {
  const s = await session();
  if (!s) return null;
  if (!(await ownsCourse(s, courseId))) return null;

  const [
    { data: enrollments, error },
    { data: progress },
    { data: attempts },
    { count: quizCount },
  ] = await Promise.all([
    s.supabase
      .from("enrollments")
      .select("id, student_id, enrolled_at, profiles(name)")
      .eq("course_id", courseId)
      .order("enrolled_at", { ascending: false }),
    s.supabase
      .from("progress")
      .select("student_id, progress_percent, completed_materials")
      .eq("course_id", courseId),
    s.supabase
      .from("quiz_attempts")
      .select("student_id, score, quiz_id, quizzes!inner(course_id)")
      .eq("quizzes.course_id", courseId)
      .not("score", "is", null),
    s.supabase
      .from("quizzes")
      .select("id", { count: "exact", head: true })
      .eq("course_id", courseId),
  ]);
  if (error) return null;

  const progressByStudent = new Map(
    (progress ?? []).map((p) => [p.student_id, p]),
  );
  const attemptsByStudent = new Map();
  for (const a of attempts ?? []) {
    const list = attemptsByStudent.get(a.student_id) ?? [];
    list.push(Number(a.score));
    attemptsByStudent.set(a.student_id, list);
  }

  const students = (enrollments ?? []).map((e) => {
    const p = progressByStudent.get(e.student_id);
    const scores = attemptsByStudent.get(e.student_id) ?? [];
    return {
      id: e.student_id,
      name: e.profiles?.name ?? "",
      enrolledAt: e.enrolled_at,
      progressPercent: p ? Math.round(Number(p.progress_percent)) : 0,
      completedMaterials: Array.isArray(p?.completed_materials)
        ? p.completed_materials.length
        : 0,
      quizAttempts: scores.length,
      avgScore: scores.length
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : null,
    };
  });

  const finishedQuizzes = new Set((attempts ?? []).map((a) => a.quiz_id)).size;
  return {
    students,
    quizCount: quizCount ?? 0,
    summary: {
      total: students.length,
      avgProgress: students.length
        ? Math.round(
            students.reduce((sum, st) => sum + st.progressPercent, 0) /
              students.length,
          )
        : 0,
      attemptsTotal: (attempts ?? []).length,
      quizzesAttempted: finishedQuizzes,
    },
  };
}

/** Every enrolment in any of the caller's courses, one row per student per course. */
export async function listAcademyEnrollments() {
  const s = await session();
  if (!s) return null;

  const { data: courses, error } = await s.supabase
    .from("courses")
    .select("id, title")
    .eq("instructor_id", s.user.id);
  if (error) return null;
  const ids = (courses ?? []).map((c) => c.id);
  if (ids.length === 0) return { enrollments: [], courses: [] };
  const titles = new Map(courses.map((c) => [c.id, c.title]));

  const [
    { data: rows, error: enrollError },
    { data: progress },
    { data: attempts },
  ] = await Promise.all([
    s.supabase
      .from("enrollments")
      .select("id, student_id, course_id, enrolled_at, profiles(name)")
      .in("course_id", ids)
      .order("enrolled_at", { ascending: false }),
    s.supabase
      .from("progress")
      .select("student_id, course_id, progress_percent")
      .in("course_id", ids),
    s.supabase
      .from("quiz_attempts")
      .select("student_id, quizzes!inner(course_id)")
      .in("quizzes.course_id", ids)
      .not("score", "is", null),
  ]);
  if (enrollError) return null;

  const percentByKey = new Map(
    (progress ?? []).map((p) => [
      `${p.student_id}:${p.course_id}`,
      Number(p.progress_percent),
    ]),
  );
  const quizzesByKey = new Map();
  for (const a of attempts ?? []) {
    const key = `${a.student_id}:${a.quizzes.course_id}`;
    quizzesByKey.set(key, (quizzesByKey.get(key) ?? 0) + 1);
  }

  const enrollments = (rows ?? []).map((e) => {
    const key = `${e.student_id}:${e.course_id}`;
    return {
      id: e.id,
      studentId: e.student_id,
      name: e.profiles?.name ?? "",
      courseId: e.course_id,
      courseTitle: titles.get(e.course_id) ?? "",
      enrolledAt: e.enrolled_at,
      progressPercent: Math.round(percentByKey.get(key) ?? 0),
      quizzesTaken: quizzesByKey.get(key) ?? 0,
    };
  });

  return {
    enrollments,
    courses: courses.map((c) => ({ id: c.id, title: c.title })),
  };
}

/** One student's profile across the caller's courses. null = not found / no enrolment in your courses. */
export async function getAcademyStudent(studentId) {
  const s = await session();
  if (!s) return null;

  const { data: courses, error } = await s.supabase
    .from("courses")
    .select("id, title, course_materials(count)")
    .eq("instructor_id", s.user.id);
  if (error) return null;
  const ids = (courses ?? []).map((c) => c.id);
  if (ids.length === 0) return null;
  const courseById = new Map(courses.map((c) => [c.id, c]));

  const [
    { data: enrollments, error: enrollError },
    { data: progress },
    { data: attempts },
    { data: certificates },
  ] = await Promise.all([
    s.supabase
      .from("enrollments")
      .select("id, course_id, enrolled_at, profiles(name)")
      .eq("student_id", studentId)
      .in("course_id", ids)
      .order("enrolled_at", { ascending: false }),
    s.supabase
      .from("progress")
      .select("course_id, progress_percent, completed_materials")
      .eq("student_id", studentId)
      .in("course_id", ids),
    s.supabase
      .from("quiz_attempts")
      .select("id, score, submitted_at, quizzes!inner(title, course_id)")
      .eq("student_id", studentId)
      .in("quizzes.course_id", ids)
      .not("score", "is", null)
      .order("submitted_at", { ascending: false }),
    s.supabase
      .from("certificates")
      .select("id, course_id, issue_date, status, unique_identifier")
      .eq("student_id", studentId)
      .in("course_id", ids)
      .order("issue_date", { ascending: false }),
  ]);
  if (enrollError || !enrollments?.length) return null;

  const progressByCourse = new Map(
    (progress ?? []).map((p) => [p.course_id, p]),
  );
  const title = (id) => courseById.get(id)?.title ?? "";
  const scores = (attempts ?? []).map((a) => Number(a.score));

  return {
    id: studentId,
    name: enrollments[0].profiles?.name ?? "",
    courses: enrollments.map((e) => {
      const p = progressByCourse.get(e.course_id);
      return {
        id: e.course_id,
        title: title(e.course_id),
        enrolledAt: e.enrolled_at,
        progressPercent: p ? Math.round(Number(p.progress_percent)) : 0,
        completedMaterials: Array.isArray(p?.completed_materials)
          ? p.completed_materials.length
          : 0,
        materialCount:
          courseById.get(e.course_id)?.course_materials?.[0]?.count ?? 0,
      };
    }),
    quizzes: (attempts ?? []).map((a) => ({
      id: a.id,
      quizTitle: a.quizzes.title,
      courseTitle: title(a.quizzes.course_id),
      score: Math.round(Number(a.score)),
      submittedAt: a.submitted_at,
    })),
    certificates: (certificates ?? []).map((c) => ({
      id: c.id,
      courseTitle: title(c.course_id),
      issuedAt: c.issue_date,
      status: c.status,
      code: c.unique_identifier,
    })),
    avgScore: scores.length
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : null,
  };
}

/** Submitted attempts of one quiz the caller owns, newest first, with a summary. null = not yours. */
export async function listQuizSubmissions(quizId) {
  const s = await session();
  if (!s) return null;

  const { data: quiz } = await s.supabase
    .from("quizzes")
    .select("id, courses!inner(instructor_id)")
    .eq("id", quizId)
    .eq("courses.instructor_id", s.user.id)
    .maybeSingle();
  if (!quiz) return null;

  const { data, error } = await s.supabase
    .from("quiz_attempts")
    .select("id, student_id, score, submitted_at, profiles(name)")
    .eq("quiz_id", quizId)
    .not("submitted_at", "is", null)
    .not("score", "is", null)
    .order("submitted_at", { ascending: false })
    .limit(200);
  if (error) return null;

  const attempts = (data ?? []).map((a) => ({
    id: a.id,
    studentId: a.student_id,
    name: a.profiles?.name ?? "",
    score: Math.round(Number(a.score)),
    submittedAt: a.submitted_at,
  }));
  const scores = attempts.map((a) => a.score);
  return {
    attempts,
    summary: {
      count: attempts.length,
      students: new Set(attempts.map((a) => a.studentId)).size,
      average: scores.length
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : null,
      highest: scores.length ? Math.max(...scores) : null,
      lowest: scores.length ? Math.min(...scores) : null,
    },
  };
}

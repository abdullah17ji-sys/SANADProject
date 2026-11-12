import { createClient as createServerSupabase } from "@/lib/supabase/server";

// Same RLS-scoped session pattern as course-repository.js.

const DAY_MS = 24 * 60 * 60 * 1000;

async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

function buildChecklist(totals) {
  const items = [
    { key: "createCourse", done: totals.courses > 0 },
    { key: "publishCourse", done: totals.published > 0 },
    { key: "addMaterial", done: totals.materials > 0 },
  ];
  const done = items.filter((i) => i.done).length;
  return {
    items,
    done,
    total: items.length,
    percent: Math.round((done / items.length) * 100),
  };
}

function buildTrend(rows) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const countByDay = new Map();
  for (const r of rows) {
    const d = new Date(r.enrolled_at);
    d.setHours(0, 0, 0, 0);
    const key = d.toISOString().slice(0, 10);
    countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
  }
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const key = new Date(today.getTime() - i * DAY_MS)
      .toISOString()
      .slice(0, 10);
    days.push({ date: key, count: countByDay.get(key) ?? 0 });
  }
  const thisWeek = days.slice(-7).reduce((sum, d) => sum + d.count, 0);
  return { days, total: rows.length, thisWeek };
}

// Empty-state shape shared by the no-courses-yet and signed-out returns.
function emptyOverview(academy, totals) {
  return {
    academy,
    totals,
    checklist: buildChecklist(totals),
    enrollmentTrend: buildTrend([]),
    uniqueStudents: 0,
    newStudentsThisMonth: 0,
    revenueEstimate: 0,
    avgQuizScore: null,
    materialsCompletionPercent: 0,
    topCourses: [],
    quizLeaders: [],
    recentEnrollments: [],
  };
}

export async function getInstructorOverview() {
  const s = await session();
  if (!s) return null;
  const { supabase, user } = s;

  const [
    { count: academyCount },
    { data: academyRows },
    { data: courseRows, error: courseError },
  ] = await Promise.all([
    supabase
      .from("academies")
      .select("id", { count: "exact", head: true })
      .eq("instructor_id", user.id),
    supabase
      .from("academies")
      .select("id, name, description, visibility, maintenance_mode, created_at")
      .eq("instructor_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1),
    supabase
      .from("courses")
      .select(
        "id, title, status, price, created_at, course_materials(count), enrollments(count)",
      )
      .eq("instructor_id", user.id)
      .order("created_at", { ascending: false }),
  ]);
  if (courseError) return null;

  const courses = (courseRows ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    status: c.status,
    price: Number(c.price),
    createdAt: c.created_at,
    materialCount: c.course_materials?.[0]?.count ?? 0,
    studentCount: c.enrollments?.[0]?.count ?? 0,
  }));

  const academyRow = academyRows?.[0];
  const academy = academyRow
    ? {
        id: academyRow.id,
        name: academyRow.name,
        description: academyRow.description ?? "",
        visible: Boolean(academyRow.visibility),
        maintenance: Boolean(academyRow.maintenance_mode),
      }
    : null;

  const totals = {
    academies: academyCount ?? 0,
    courses: courses.length,
    published: courses.filter((c) => c.status === "published").length,
    draft: courses.filter((c) => c.status === "draft").length,
    archived: courses.filter((c) => c.status === "archived").length,
    materials: courses.reduce((sum, c) => sum + c.materialCount, 0),
    enrollments: courses.reduce((sum, c) => sum + c.studentCount, 0),
  };

  const courseIds = courses.map((c) => c.id);
  if (courseIds.length === 0)
    return { ...emptyOverview(academy, totals), recentCourses: [] };

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const trendStart = new Date(Date.now() - 30 * DAY_MS);

  const [
    { data: enrollmentRows },
    { data: progressRows },
    { data: attemptRows },
    { data: recentRows },
  ] = await Promise.all([
    supabase
      .from("enrollments")
      .select("student_id, course_id, enrolled_at, access_source")
      .in("course_id", courseIds),
    supabase
      .from("progress")
      .select("progress_percent")
      .in("course_id", courseIds),
    supabase
      .from("quiz_attempts")
      .select("score, quiz_id, quizzes!inner(course_id, title)")
      .in("quizzes.course_id", courseIds)
      .not("score", "is", null),
    supabase
      .from("enrollments")
      .select("id, enrolled_at, course_id, courses(title), profiles(name)")
      .in("course_id", courseIds)
      .order("enrolled_at", { ascending: false })
      .limit(5),
  ]);

  const enrollments = enrollmentRows ?? [];
  const uniqueStudents = new Set(enrollments.map((e) => e.student_id)).size;
  const newStudentsThisMonth = new Set(
    enrollments
      .filter((e) => new Date(e.enrolled_at) >= monthStart)
      .map((e) => e.student_id),
  ).size;

  const priceByCourse = new Map(courses.map((c) => [c.id, c.price]));
  const revenueEstimate = enrollments
    .filter((e) => e.access_source === "payment")
    .reduce((sum, e) => sum + (priceByCourse.get(e.course_id) ?? 0), 0);

  const progress = progressRows ?? [];
  const materialsCompletionPercent = progress.length
    ? Math.round(
        progress.reduce((sum, p) => sum + Number(p.progress_percent), 0) /
          progress.length,
      )
    : 0;

  const attempts = attemptRows ?? [];
  const avgQuizScore = attempts.length
    ? Math.round(
        attempts.reduce((sum, a) => sum + Number(a.score), 0) / attempts.length,
      )
    : null;

  const quizTotals = new Map();
  for (const a of attempts) {
    const entry = quizTotals.get(a.quiz_id) ?? {
      title: a.quizzes?.title ?? "",
      total: 0,
      count: 0,
    };
    entry.total += Number(a.score);
    entry.count += 1;
    quizTotals.set(a.quiz_id, entry);
  }
  const quizLeaders = [...quizTotals.values()]
    .map((e) => ({ title: e.title, avgScore: Math.round(e.total / e.count) }))
    .sort((a, b) => b.avgScore - a.avgScore)
    .slice(0, 3);

  const topCourses = [...courses]
    .filter((c) => c.studentCount > 0)
    .sort((a, b) => b.studentCount - a.studentCount)
    .slice(0, 3);

  const recentEnrollments = (recentRows ?? []).map((r) => ({
    id: r.id,
    enrolledAt: r.enrolled_at,
    courseTitle: r.courses?.title ?? "",
    studentName: r.profiles?.name ?? "",
  }));

  return {
    academy,
    totals,
    checklist: buildChecklist(totals),
    enrollmentTrend: buildTrend(
      enrollments.filter((e) => new Date(e.enrolled_at) >= trendStart),
    ),
    uniqueStudents,
    newStudentsThisMonth,
    revenueEstimate,
    avgQuizScore,
    materialsCompletionPercent,
    topCourses,
    quizLeaders,
    recentEnrollments,
    recentCourses: courses.slice(0, 5),
  };
}

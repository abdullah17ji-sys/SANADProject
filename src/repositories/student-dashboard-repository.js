import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { currentAcademySlug } from "@/repositories/academy-repository";

/**
 * Data for the student home page (/dashboard for students).
 *
 * One read-only database call, student_dashboard(), computes everything for
 * the CALLER only (stats, courses, to-do list, latest certificates). On an
 * academy's own subdomain it is narrowed to that academy, the same rule
 * Explore uses. Nothing here issues a certificate: opening the course does.
 */

export const TODO_KINDS = [
  "certificate_ready",
  "quiz_retry",
  "quiz_new",
  "survey",
];

function toInt(value) {
  if (value == null || value === "") return null;
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? n : null;
}

function toCount(value) {
  return Math.max(0, toInt(value) ?? 0);
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

/** RPC payload -> UI shape (exported for tests). */
export function mapStudentDashboard(data) {
  const stats = data?.stats ?? {};
  return {
    academy: data?.academy?.slug
      ? { name: data.academy.name ?? "", slug: data.academy.slug }
      : null,
    stats: {
      enrolled: toCount(stats.enrolled),
      completed: toCount(stats.completed),
      inProgress: toCount(stats.in_progress),
      certificates: toCount(stats.certificates),
      avgQuizScore: toInt(stats.avg_quiz_score),
    },
    courses: list(data?.courses).map((c) => ({
      id: c.id,
      title: c.title ?? "",
      category: c.category ?? "",
      archived: c.status === "archived",
      academyName: c.academy_name ?? "",
      academySlug: c.academy_slug ?? null,
      enrolledAt: c.enrolled_at,
      progressPercent: Math.min(100, toCount(c.progress_percent)),
      materialsTotal: toCount(c.materials_total),
      materialsDone: toCount(c.materials_done),
      completed: Boolean(c.completed),
    })),
    // Unknown kinds (a newer database than this page) are skipped, not shown blank.
    todo: list(data?.todo)
      .filter((item) => TODO_KINDS.includes(item?.kind))
      .map((item) => ({
        kind: item.kind,
        courseId: item.course_id,
        courseTitle: item.course_title ?? "",
        quizId: item.quiz_id ?? null,
        quizTitle: item.quiz_title ?? "",
        bestScore: toInt(item.best_score),
        minScore: toInt(item.min_score),
      })),
    certificates: list(data?.certificates).map((c) => ({
      code: c.code,
      courseTitle: c.course_title ?? "",
      academyName: c.academy_name ?? "",
      issueDate: c.issue_date,
      status: c.status,
    })),
  };
}

/** Empty dashboard: used when signed out or the call fails, so the page still renders. */
export const EMPTY_DASHBOARD = mapStudentDashboard(null);

/** The caller's student dashboard, narrowed to the current academy subdomain if any. */
export async function getStudentDashboard() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return EMPTY_DASHBOARD;

  const { data, error } = await supabase.rpc("student_dashboard", {
    p_academy_slug: await currentAcademySlug(),
  });
  if (error) return EMPTY_DASHBOARD;
  return mapStudentDashboard(data);
}

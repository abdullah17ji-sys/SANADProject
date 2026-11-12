import { createClient as createServerSupabase } from "@/lib/supabase/server";

/**
 * Data access for study plans (FR56 / FR83), under the CALLER'S session. RLS
 * ("students manage their own study plans" / "... tasks in their own study plans") limits
 * every read and write to the student's own plan; the service checks the enrollment.
 *
 * Every function returns { ok: true, ... } or { ok: false, reason }.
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

const toTask = (t) => ({
  id: t.id,
  kind: t.kind,
  refId: t.ref_id,
  title: t.title,
  scheduledOn: t.scheduled_on,
  minutes: t.minutes,
  tip: t.tip,
  done: t.is_done,
  order: t.order,
});

/** The caller's plan for one course with its tasks in schedule order, or plan: null. */
export async function getStudyPlan(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("study_plans")
    .select(
      "id, hours_per_week, target_date, study_days, summary, generated_at, updated_at, " +
        "study_plan_tasks(id, kind, ref_id, title, scheduled_on, minutes, tip, is_done, order)",
    )
    .eq("course_id", courseId)
    .eq("student_id", s.user.id)
    .maybeSingle();
  if (error) return { ok: false, reason: "unknown" };
  if (!data) return { ok: true, plan: null };
  const tasks = (data.study_plan_tasks ?? [])
    .map(toTask)
    .sort(
      (a, b) =>
        (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") ||
        a.order - b.order,
    );
  return {
    ok: true,
    plan: {
      id: data.id,
      hoursPerWeek: data.hours_per_week,
      targetDate: data.target_date,
      studyDays: data.study_days ?? [],
      summary: data.summary,
      generatedAt: data.generated_at,
      tasks,
    },
  };
}

/** Creates or replaces the caller's plan for the course. */
export async function saveStudyPlan({ courseId, settings, summary, tasks }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const now = new Date().toISOString();
  const { data: plan, error } = await s.supabase
    .from("study_plans")
    .upsert(
      {
        student_id: s.user.id,
        course_id: courseId,
        hours_per_week: settings.hoursPerWeek,
        target_date: settings.targetDate,
        study_days: settings.studyDays,
        summary,
        generated_at: now,
        updated_at: now,
      },
      { onConflict: "student_id,course_id" },
    )
    .select("id")
    .single();
  if (error) return { ok: false, reason: "unknown" };

  const { error: clearError } = await s.supabase
    .from("study_plan_tasks")
    .delete()
    .eq("study_plan_id", plan.id);
  if (clearError) return { ok: false, reason: "unknown" };

  if (tasks.length) {
    const { error: insertError } = await s.supabase
      .from("study_plan_tasks")
      .insert(
        tasks.map((t, order) => ({
          study_plan_id: plan.id,
          kind: t.kind,
          ref_id: t.refId,
          title: t.title,
          scheduled_on: t.scheduledOn,
          deadline: `${t.scheduledOn}T23:59:59Z`,
          minutes: t.minutes,
          tip: t.tip ?? null,
          order,
        })),
      );
    if (insertError) return { ok: false, reason: "unknown" };
  }
  return { ok: true, planId: plan.id };
}

/** Ticks or unticks one of the caller's tasks. */
export async function setTaskDone(taskId, done) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("study_plan_tasks")
    .update({ is_done: done, done_at: done ? new Date().toISOString() : null })
    .eq("id", taskId)
    .select("id");
  if (error) return { ok: false, reason: "unknown" };
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

export async function deleteStudyPlan(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { error } = await s.supabase
    .from("study_plans")
    .delete()
    .eq("course_id", courseId)
    .eq("student_id", s.user.id);
  return error ? { ok: false, reason: "unknown" } : { ok: true };
}

/**
 * Inputs for scheduling that aren't on the course page: extracted text size per material
 * (for reading time), the caller's latest quiz weak areas in this course, and whether the
 * course has flashcards.
 */
export async function getPlanInputs(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };

  const [materials, chunks, quizzes, concepts] = await Promise.all([
    s.supabase
      .from("course_materials")
      .select("id, type, ai_active_hash")
      .eq("course_id", courseId),
    s.supabase
      .from("course_chunks")
      .select("material_id, file_hash, token_count")
      .eq("course_id", courseId)
      .limit(5000),
    s.supabase.from("quizzes").select("id").eq("course_id", courseId),
    s.supabase
      .from("material_concepts")
      .select("id", { count: "exact", head: true })
      .eq("course_id", courseId),
  ]);

  const active = new Map(
    (materials.data ?? []).map((m) => [m.id, m.ai_active_hash]),
  );
  const tokens = {};
  for (const c of chunks.data ?? []) {
    if (active.get(c.material_id) !== c.file_hash) continue;
    tokens[c.material_id] = (tokens[c.material_id] ?? 0) + (c.token_count ?? 0);
  }

  let weakAreas = [];
  const quizIds = (quizzes.data ?? []).map((q) => q.id);
  if (quizIds.length) {
    const { data: attempts } = await s.supabase
      .from("quiz_attempts")
      .select("weak_areas, submitted_at")
      .eq("student_id", s.user.id)
      .in("quiz_id", quizIds)
      .eq("ai_feedback_status", "ready")
      .order("submitted_at", { ascending: false })
      .limit(5);
    weakAreas = (attempts ?? [])
      .flatMap((a) => (Array.isArray(a.weak_areas) ? a.weak_areas : []))
      .filter((w) => typeof w?.topic === "string" && w.topic.trim());
  }

  return {
    ok: true,
    tokens,
    weakAreas,
    hasFlashcards: (concepts.count ?? 0) > 0,
  };
}

import { chatJson } from "@/lib/ai/llm";
import {
  buildTipsMessages,
  estimateMaterialMinutes,
  hoursNeeded,
  mergeLiveSessions,
  planItems,
  scheduleItems,
  tipsOutputSchema,
  normalizeTips,
  toDay,
} from "@/lib/study-plan/schedule";
import { getCourseAccess } from "@/repositories/rag-repository";
import { getCourseForStudent } from "@/repositories/learning-repository";
import { listCourseQuizzes } from "@/repositories/student-quiz-repository";
import { listCourseSessions } from "@/repositories/live-session-repository";
import {
  deleteStudyPlan,
  getPlanInputs,
  getStudyPlan,
  saveStudyPlan,
  setTaskDone,
} from "@/repositories/study-plan-repository";

/**
 * Study plan service (FR56 access study plan, FR83 generate a personalised plan).
 *
 * The schedule itself is deterministic (lib/study-plan/schedule.js): unfinished materials,
 * quizzes not yet passed and the weak areas found by quiz feedback, spread over the
 * student's study days. The AI personalises it with a summary and a tip per task; if the
 * AI is unavailable the plan is still saved, just without them.
 */

export const defaultDeps = {
  getCourseAccess,
  getCourseForStudent,
  listCourseQuizzes,
  listCourseSessions,
  getPlanInputs,
  getStudyPlan,
  saveStudyPlan,
  setTaskDone,
  deleteStudyPlan,
  chatJson,
  today: () => toDay(new Date()),
};

// Students plan their study; the owner may build a personal plan to preview the feature
// (it is their own row, like any student's).
async function studentAccess(courseId, deps) {
  const access = await deps.getCourseAccess(courseId);
  if (!access.ok) return access;
  if (access.role !== "student" && access.role !== "owner")
    return { ok: false, reason: "forbidden" };
  if (access.course.status === "archived")
    return { ok: false, reason: "archived" };
  return access;
}

/** What the schedule is built from, gathered under the student's session. */
async function gatherItems(courseId, deps) {
  const [course, quizzes, inputs, live] = await Promise.all([
    deps.getCourseForStudent(courseId),
    deps.listCourseQuizzes(courseId),
    deps.getPlanInputs(courseId),
    deps.listCourseSessions(courseId),
  ]);
  if (!course || !inputs.ok) return null;
  const materials = course.materials.map((m) => ({
    id: m.id,
    title: m.title,
    completed: m.completed,
    minutes: estimateMaterialMinutes({
      type: m.type,
      tokens: inputs.tokens[m.id],
    }),
  }));
  return {
    course,
    liveSessions: live?.ok
      ? live.sessions.filter((s) => s.status === "scheduled")
      : [],
    weakAreas: inputs.weakAreas,
    items: planItems({
      materials,
      quizzes,
      weakAreas: inputs.weakAreas,
      hasFlashcards: inputs.hasFlashcards,
    }),
  };
}

/**
 * Builds (or rebuilds) the caller's plan from today.
 * @param {{ courseId: string, settings: { hoursPerWeek: number, studyDays: number[],
 *   targetDate: string | null }, locale: "ar" | "en" }} input  validated by the action
 */
export async function buildStudyPlan(
  { courseId, settings, locale },
  deps = defaultDeps,
) {
  const access = await studentAccess(courseId, deps);
  if (!access.ok) return access;

  const gathered = await gatherItems(courseId, deps);
  if (!gathered) return { ok: false, reason: "unknown" };
  const today = deps.today();
  if (settings.targetDate && settings.targetDate < today)
    return { ok: false, reason: "past_date" };
  if (!gathered.items.length && !gathered.liveSessions.length)
    return { ok: false, reason: "nothing_to_plan" };

  const scheduled = scheduleItems(gathered.items, { today, ...settings });
  const schedule = {
    ...scheduled,
    tasks: mergeLiveSessions(scheduled.tasks, gathered.liveSessions, { today }),
  };

  let summary = null;
  let tips = new Map();
  try {
    const { system, user } = buildTipsMessages({
      courseTitle: gathered.course.title,
      tasks: schedule.tasks,
      weakAreas: gathered.weakAreas,
      settings,
      language: locale === "ar" ? "ar" : "en",
    });
    const raw = await deps.chatJson({
      system,
      user,
      schema: tipsOutputSchema,
      attempts: 1,
    });
    ({ summary, tips } = normalizeTips(raw, schedule.tasks.length));
  } catch (error) {
    console.warn("[study-plan] tips unavailable:", error?.message);
  }

  const saved = await deps.saveStudyPlan({
    courseId,
    settings,
    summary,
    tasks: schedule.tasks.map((t, i) => ({
      kind: t.kind,
      refId: t.refId,
      // Flashcard sessions have no title of their own; parts keep "n/of" in the title.
      title: `${t.title}${t.part ? ` (${t.part.n}/${t.part.of})` : ""}`.trim(),
      scheduledOn: t.scheduledOn,
      minutes: t.minutes,
      tip: tips.get(i) ?? null,
    })),
  });
  if (!saved.ok) return saved;
  return { ok: true, withTips: summary !== null };
}

/** The plan page: the plan (or null), and progress figures. Students only. */
export async function getStudyPlanPage(courseId, deps = defaultDeps) {
  const access = await deps.getCourseAccess(courseId);
  if (!access.ok) return access;
  const preview = access.role === "owner";

  const result = await deps.getStudyPlan(courseId);
  if (!result.ok) return result;
  const today = deps.today();
  const plan = result.plan;
  if (!plan) return { ok: true, preview, plan: null, today };

  const course = await deps.getCourseForStudent(courseId);
  const completed = new Set(
    course?.materials.filter((m) => m.completed).map((m) => m.id) ?? [],
  );
  const quizzes = await deps.listCourseQuizzes(courseId);
  const passed = new Set(
    quizzes.filter((q) => (q.bestScore ?? 0) >= 70).map((q) => q.id),
  );

  // A task counts as done when ticked, or when its material / quiz is done elsewhere.
  const tasks = plan.tasks.map((t) => ({
    ...t,
    done:
      t.done ||
      (t.kind === "material" && completed.has(t.refId)) ||
      (t.kind === "quiz" && passed.has(t.refId)),
  }));
  const doneMinutes = tasks
    .filter((t) => t.done)
    .reduce((s, t) => s + (t.minutes ?? 0), 0);
  const totalMinutes = tasks.reduce((s, t) => s + (t.minutes ?? 0), 0);
  const overdue = tasks.filter((t) => !t.done && t.scheduledOn < today).length;
  const lastDay = tasks.at(-1)?.scheduledOn ?? null;
  const needed =
    plan.targetDate && lastDay && lastDay > plan.targetDate
      ? hoursNeeded(
          tasks.filter((t) => !t.done),
          { today, targetDate: plan.targetDate, studyDays: plan.studyDays },
        )
      : null;

  return {
    ok: true,
    preview,
    today,
    plan: {
      ...plan,
      tasks,
      stats: {
        done: tasks.filter((t) => t.done).length,
        total: tasks.length,
        doneMinutes,
        totalMinutes,
        overdue,
        lastDay,
        hoursNeeded: needed,
      },
    },
  };
}

export async function toggleStudyTask(
  { courseId, taskId, done },
  deps = defaultDeps,
) {
  const access = await studentAccess(courseId, deps);
  if (!access.ok) return access;
  return deps.setTaskDone(taskId, done);
}

export async function removeStudyPlan(courseId, deps = defaultDeps) {
  const access = await studentAccess(courseId, deps);
  if (!access.ok) return access;
  return deps.deleteStudyPlan(courseId);
}

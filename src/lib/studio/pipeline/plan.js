import { z } from "zod";

/**
 * "Generate full course" orchestration logic, kept free of I/O so it can be unit tested and
 * shared by the Mastra workflow (src/mastra/studio/pipeline), the route handler and the UI.
 * Safe to import in the browser.
 *
 *   brief -> syllabus -> for each lesson: content -> quiz -> storyboard -> narration -> final exam
 *
 * A task is { id, step, lessonId?, lessonTitle?, action: "run" | "skip", reason? }. Skipped
 * tasks still count toward progress (they finish instantly) so the bar moves evenly.
 */

export const PIPELINE_JOB_KIND = "pipeline";

/** Every step, in execution order. */
export const PIPELINE_STEPS = ["brief", "syllabus", "content", "quiz", "storyboard", "narration", "finalExam"];
export const LESSON_STEPS = ["content", "quiz", "storyboard", "narration"];

/** Lessons processed at the same time (each one runs its own steps in order). */
export const LESSON_CONCURRENCY = 4;

/** Rough relative cost of each step, used for the progress bar. */
export const STEP_WEIGHTS = {
  brief: 2,
  syllabus: 3,
  content: 4,
  quiz: 2,
  storyboard: 3,
  narration: 2,
  finalExam: 3,
};

/** Lessons assumed before a syllabus exists (only shapes the early progress estimate). */
export const DEFAULT_LESSON_ESTIMATE = 8;

/**
 * A run still marked "running" but not touched for this long belongs to a request that died
 * (the route's maxDuration is 800 s). It no longer blocks a new run.
 */
export const STALE_JOB_MS = 15 * 60 * 1000;

/** Task statuses streamed to the client. */
export const TASK_STATUSES = ["running", "done", "skipped", "failed", "cancelled"];

/** Service failures that make every later step pointless: stop the whole run. */
export const FATAL_REASONS = new Set(["not_configured", "unauthenticated", "forbidden"]);

export const PipelineOptionsSchema = z
  .object({
    /** Re-create what already exists (brief, syllabus, lesson assets, final exam). */
    regenerate: z.boolean().default(false),
    include: z
      .object({
        content: z.boolean().default(true),
        quizzes: z.boolean().default(true),
        storyboard: z.boolean().default(true),
        narration: z.boolean().default(true),
        finalExam: z.boolean().default(true),
      })
      // prefault: zod 4's .default() returns the value as-is, without the inner defaults.
      .prefault({}),
  })
  .prefault({});

/** Options with defaults filled in; anything malformed falls back to the defaults. */
export function readPipelineOptions(raw) {
  const parsed = PipelineOptionsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : PipelineOptionsSchema.parse({});
}

export const taskId = (step, lessonId) => (lessonId ? `${step}:${lessonId}` : step);

const task = (step, action, reason, lesson) => ({
  id: taskId(step, lesson?.id),
  step,
  ...(lesson && { lessonId: lesson.id, lessonTitle: lesson.title ?? "" }),
  action,
  ...(reason && { reason }),
});

/**
 * Brief + syllabus tasks.
 * @param {{ brief?: object | null, syllabus?: object | null }} project
 * @param {ReturnType<typeof readPipelineOptions>} options
 * @param {{ lessonCount?: number }} [state] lessons already in the DB (a syllabus with no lesson
 *   rows is re-synced by regenerating it).
 */
export function planProjectTasks(project, options, { lessonCount } = {}) {
  const { regenerate } = options;
  const hasBrief = Boolean(project?.brief);
  const hasSyllabus = Boolean(project?.syllabus?.modules?.length) && lessonCount !== 0;
  return [
    task("brief", hasBrief && !regenerate ? "skip" : "run", hasBrief && !regenerate ? "exists" : undefined),
    task(
      "syllabus",
      hasSyllabus && !regenerate ? "skip" : "run",
      hasSyllabus && !regenerate ? "exists" : undefined,
    ),
  ];
}

const isReady = (status, value) => status === "ready" && value != null;

/**
 * Per-lesson tasks, grouped by lesson (each group runs in order).
 * @param {Array<{ id: string, title?: string, content?: object | null, contentStatus?: string,
 *   quiz?: object | null, quizStatus?: string, storyboard?: object | null, storyboardStatus?: string }>} lessons
 * @param {ReturnType<typeof readPipelineOptions>} options
 * @param {{ narration: boolean }} capabilities narration = ElevenLabs configured
 * @returns {Array<{ lessonId: string, lessonTitle: string, tasks: object[] }>}
 */
export function planLessonTasks(lessons, options, { narration }) {
  const { regenerate, include } = options;
  return (lessons ?? []).map((lesson) => {
    const decide = (step, included, exists) => {
      if (!included) return task(step, "skip", "excluded", lesson);
      if (exists && !regenerate) return task(step, "skip", "exists", lesson);
      return task(step, "run", undefined, lesson);
    };
    // Regenerating the content invalidates what was derived from it.
    const contentRuns = include.content && (regenerate || !isReady(lesson.contentStatus, lesson.content));
    const tasks = [
      decide("content", include.content, isReady(lesson.contentStatus, lesson.content)),
      decide("quiz", include.quizzes, isReady(lesson.quizStatus, lesson.quiz) && !contentRuns),
      decide(
        "storyboard",
        include.storyboard,
        isReady(lesson.storyboardStatus, lesson.storyboard) && !contentRuns,
      ),
      !include.narration
        ? task("narration", "skip", "excluded", lesson)
        : !narration
          ? task("narration", "skip", "not_configured", lesson)
          : // Always "run": the voice service caches per scene by source hash, so unchanged
            // scenes cost nothing and edited ones are re-voiced.
            task("narration", "run", undefined, lesson),
    ];
    return { lessonId: lesson.id, lessonTitle: lesson.title ?? "", tasks };
  });
}

/** @param {{ finalExam?: object | null }} project */
export function planFinalExamTask(project, options) {
  if (!options.include.finalExam) return task("finalExam", "skip", "excluded");
  if (project?.finalExam && !options.regenerate) return task("finalExam", "skip", "exists");
  return task("finalExam", "run");
}

/** Placeholder lesson tasks used for the progress estimate before the syllabus exists. */
export function estimateLessonTasks(count, options, capabilities) {
  const fake = Array.from({ length: Math.max(0, count) }, (_, i) => ({ id: `estimate-${i}`, title: "" }));
  return planLessonTasks(fake, options, capabilities);
}

/** Lessons in a syllabus (0 without one). */
export function syllabusLessonCount(syllabus) {
  return (syllabus?.modules ?? []).reduce((n, m) => n + (m.lessons?.length ?? 0), 0);
}

/** Flat ordered task list: project tasks, lesson groups in order, final exam. */
export function flattenPlan({ projectTasks = [], lessonGroups = [], finalExam = null }) {
  return [...projectTasks, ...lessonGroups.flatMap((g) => g.tasks), ...(finalExam ? [finalExam] : [])];
}

/** Whole plan for a project as it is now (what the UI previews before a run). */
export function planPipeline({ project, lessons, options: rawOptions, capabilities }) {
  const options = readPipelineOptions(rawOptions);
  const projectTasks = planProjectTasks(project, options, { lessonCount: lessons?.length ?? 0 });
  const resyllabus = projectTasks[1].action === "run";
  const lessonGroups = resyllabus
    ? estimateLessonTasks(
        syllabusLessonCount(project?.syllabus) || DEFAULT_LESSON_ESTIMATE,
        // A new syllabus means new lessons: everything included will run.
        { ...options, regenerate: true },
        capabilities,
      )
    : planLessonTasks(lessons, options, capabilities);
  return {
    options,
    estimated: resyllabus,
    tasks: flattenPlan({ projectTasks, lessonGroups, finalExam: planFinalExamTask(project, options) }),
  };
}

/** Counts of planned work, for the UI ("12 steps to run, 4 already done"). */
export function planSummary(tasks) {
  const run = tasks.filter((t) => t.action === "run").length;
  return { total: tasks.length, run, skip: tasks.length - run };
}

const weightOf = (t) => STEP_WEIGHTS[t.step] ?? 1;

/**
 * Progress over a plan that can be replaced mid-run (after the syllabus exists the estimated
 * lesson tasks become the real ones). The percentage never goes down and only reaches 100
 * when finish() is called.
 */
export function createProgressTracker(tasks = []) {
  let plan = [...tasks];
  const finished = new Set();
  let last = 0;
  let complete = false;

  const percent = () => {
    if (complete) return 100;
    const total = plan.reduce((s, t) => s + weightOf(t), 0);
    if (!total) return last;
    const done = plan.reduce((s, t) => s + (finished.has(t.id) ? weightOf(t) : 0), 0);
    const value = Math.min(99, Math.floor((done / total) * 100));
    last = Math.max(last, value);
    return last;
  };

  return {
    /** Replace the remaining plan; tasks already finished stay finished. */
    setTasks(next) {
      plan = [...next];
    },
    /** Mark a task finished (done, skipped, failed or cancelled); returns the new percentage. */
    finish(id) {
      if (id) finished.add(id);
      return percent();
    },
    complete() {
      complete = true;
      return 100;
    },
    percent,
    get tasks() {
      return plan;
    },
    isFinished: (id) => finished.has(id),
  };
}

// --- Outcome & stage --------------------------------------------------------------------------

const STAGE_RANK = { idea: 0, brief: 1, syllabus: 2, content: 3, media: 4, ready: 5, published: 6, archived: 7 };

/**
 * Stage after a run, from what actually exists. Only ever moves forward, and never touches a
 * published/archived project.
 *   content: every lesson has content
 *   media:   + every lesson has a storyboard and full narration
 *   ready:   + every lesson has a quiz and the course has a final exam
 * @param {{ stage: string, finalExam?: object | null }} project
 * @param {Array<{ id: string, contentStatus: string, quizStatus: string, storyboardStatus: string }>} lessons
 * @param {Record<string, { ready: number, total: number }>} narration per lesson id
 * @returns {string} the stage to store (may equal the current one)
 */
export function computeFinalStage(project, lessons, narration = {}) {
  const current = project?.stage ?? "idea";
  if (current === "published" || current === "archived") return current;
  const list = lessons ?? [];
  let target = current;
  if (list.length) {
    const all = (pred) => list.every(pred);
    const contentDone = all((l) => l.contentStatus === "ready");
    const mediaDone =
      contentDone &&
      all((l) => l.storyboardStatus === "ready" && isNarrated(narration[l.id]));
    const assessDone = all((l) => l.quizStatus === "ready") && Boolean(project?.finalExam);
    if (mediaDone && assessDone) target = "ready";
    else if (mediaDone) target = "media";
    else if (contentDone) target = "content";
  }
  return (STAGE_RANK[target] ?? 0) > (STAGE_RANK[current] ?? 0) ? target : current;
}

export function isNarrated(entry) {
  return Boolean(entry && entry.total > 0 && entry.ready >= entry.total);
}

/** Tally of finished task statuses. */
export function tallyResults(results) {
  const counts = { done: 0, skipped: 0, failed: 0, cancelled: 0 };
  for (const r of results) if (counts[r.status] !== undefined) counts[r.status]++;
  return counts;
}

/** Final job status from how the run ended. */
export function finalJobStatus({ cancelled, fatal }) {
  if (cancelled) return "cancelled";
  if (fatal) return "failed";
  return "succeeded";
}

/** Is a job row still really running (not a leftover from a request that died)? */
export function isActiveJob(job, now = Date.now()) {
  if (!job || (job.status !== "running" && job.status !== "queued")) return false;
  const updated = Date.parse(job.updatedAt ?? job.createdAt ?? "");
  return Number.isFinite(updated) && now - updated < STALE_JOB_MS;
}

/** Display status of a job row, "interrupted" for stale running rows. */
export function jobDisplayStatus(job, now = Date.now()) {
  if (!job) return null;
  if ((job.status === "running" || job.status === "queued") && !isActiveJob(job, now)) return "interrupted";
  return job.status;
}

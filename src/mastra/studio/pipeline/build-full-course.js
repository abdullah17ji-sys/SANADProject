import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import {
  LESSON_CONCURRENCY,
  PipelineOptionsSchema,
  flattenPlan,
  planFinalExamTask,
  planLessonTasks,
  planProjectTasks,
} from "@/lib/studio/pipeline/plan";

/**
 * "buildFullCourse": idea -> complete course, one click.
 *
 *   brief -> syllabus -> lessons (foreach, LESSON_CONCURRENCY at a time):
 *                          content -> quiz -> storyboard -> narration
 *                     -> final exam
 *
 * The steps only orchestrate: every piece of generation goes through the AI Studio service
 * contract (generateBrief, generateSyllabus, ...), which runs under the instructor's session
 * and saves its own output. Those functions, the project/lesson loaders and the run control
 * (progress, cancellation, events — src/lib/studio/pipeline/control.js) are handed to the run
 * through its RequestContext under PIPELINE_CONTEXT_KEY, so this file has no server imports
 * and the run is fully testable.
 *
 * Steps never throw for a generation failure: a failed lesson asset is recorded and the run
 * moves on; a failure nothing can recover from (brief, syllabus, missing AI key, lost
 * session) stops scheduling and the remaining steps return immediately.
 */

export const PIPELINE_CONTEXT_KEY = "studioPipeline";

/**
 * @typedef {{
 *   services: {
 *     generateBrief: Function, generateSyllabus: Function, generateLessonContent: Function,
 *     generateLessonQuiz: Function, generateStoryboard: Function,
 *     generateLessonNarration: Function, generateFinalExam: Function,
 *   },
 *   loadProject: (projectId: string) => Promise<object | null>,
 *   loadLessons: (projectId: string) => Promise<object[]>,
 *   capabilities: { narration: boolean },
 *   control: ReturnType<typeof import("@/lib/studio/pipeline/control").createPipelineControl>,
 * }} PipelineDeps
 */

/** @returns {PipelineDeps} */
function depsOf(requestContext) {
  const deps = requestContext?.get?.(PIPELINE_CONTEXT_KEY);
  if (!deps?.control || !deps?.services) {
    throw new Error("buildFullCourse needs its dependencies in requestContext");
  }
  return deps;
}

/** Lessons built in parallel (each runs its own agent calls). STUDIO_LESSON_CONCURRENCY overrides. */
function lessonConcurrency() {
  const n = Number.parseInt(process.env.STUDIO_LESSON_CONCURRENCY ?? "", 10);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : LESSON_CONCURRENCY;
}

const RunInputSchema = z.object({
  projectId: z.string().min(1),
  options: PipelineOptionsSchema,
});

const TaskSchema = z.object({
  id: z.string(),
  step: z.string(),
  lessonId: z.string().optional(),
  lessonTitle: z.string().optional(),
  action: z.enum(["run", "skip"]),
  reason: z.string().optional(),
});

const LessonGroupSchema = z.object({
  projectId: z.string(),
  lessonId: z.string(),
  lessonTitle: z.string(),
  /** Usable content / storyboard already saved before this run. */
  hasContent: z.boolean(),
  hasStoryboard: z.boolean(),
  tasks: z.array(TaskSchema),
});

const LessonResultSchema = z.object({
  lessonId: z.string(),
  statuses: z.record(z.string(), z.string()),
});

const RunOutputSchema = z.object({
  fatal: z.string().nullable(),
  cancelled: z.boolean(),
});

const ready = (status, value) => status === "ready" && value != null;

export const briefStep = createStep({
  id: "brief",
  description: "Course brief from the idea (kept when it exists, unless regenerating).",
  inputSchema: RunInputSchema,
  outputSchema: RunInputSchema,
  execute: async ({ inputData, requestContext }) => {
    const { services, loadProject, loadLessons, control } = depsOf(requestContext);
    const { projectId, options } = inputData;
    if (await control.shouldStop()) return inputData;
    const project = await loadProject(projectId);
    if (!project) {
      control.fail("not_found");
      return inputData;
    }
    const lessons = await loadLessons(projectId);
    const [task] = planProjectTasks(project, options, { lessonCount: lessons.length });
    if (task.action === "skip") control.skip(task);
    else await control.run(task, () => services.generateBrief(projectId), { fatal: true });
    return inputData;
  },
});

export const syllabusStep = createStep({
  id: "syllabus",
  description: "Modules and lessons; then plans the per-lesson work.",
  inputSchema: RunInputSchema,
  outputSchema: z.array(LessonGroupSchema),
  execute: async ({ inputData, requestContext }) => {
    const { services, loadProject, loadLessons, capabilities, control } = depsOf(requestContext);
    const { projectId, options } = inputData;
    if (await control.shouldStop()) return [];
    let project = await loadProject(projectId);
    if (!project) {
      control.fail("not_found");
      return [];
    }
    let lessons = await loadLessons(projectId);
    const projectTasks = planProjectTasks(project, options, { lessonCount: lessons.length });
    const task = projectTasks[1];
    if (task.action === "skip") {
      control.skip(task);
    } else {
      const outcome = await control.run(task, () => services.generateSyllabus(projectId), { fatal: true });
      if (outcome.status !== "done") return [];
      project = (await loadProject(projectId)) ?? project;
      lessons = await loadLessons(projectId);
    }

    const groups = planLessonTasks(lessons, options, capabilities);
    control.setPlan(
      flattenPlan({ projectTasks, lessonGroups: groups, finalExam: planFinalExamTask(project, options) }),
    );
    const byId = new Map(lessons.map((l) => [l.id, l]));
    return groups.map((g) => {
      const lesson = byId.get(g.lessonId);
      return {
        projectId,
        lessonId: g.lessonId,
        lessonTitle: g.lessonTitle,
        hasContent: ready(lesson?.contentStatus, lesson?.content),
        hasStoryboard: ready(lesson?.storyboardStatus, lesson?.storyboard),
        tasks: g.tasks,
      };
    });
  },
});

export const lessonStep = createStep({
  id: "lesson",
  description: "One lesson: content -> quiz -> storyboard -> narration.",
  inputSchema: LessonGroupSchema,
  outputSchema: LessonResultSchema,
  execute: async ({ inputData, requestContext }) => {
    const { services, control } = depsOf(requestContext);
    const { lessonId } = inputData;
    let { hasContent, hasStoryboard } = inputData;
    const statuses = {};

    for (const task of inputData.tasks) {
      if (await control.shouldStop()) {
        statuses[task.step] = "cancelled";
        break;
      }
      const needs = task.step === "narration" ? hasStoryboard : task.step === "content" ? true : hasContent;
      let outcome;
      if (task.action === "skip") outcome = control.skip(task);
      else if (!needs) outcome = control.skip(task, "blocked");
      else outcome = await control.run(task, () => callLessonService(services, task.step, lessonId), {
        softReasons: task.step === "narration" ? ["not_configured"] : [],
      });
      statuses[task.step] = outcome.status;

      if (task.action === "run" && needs) {
        if (task.step === "content") hasContent = outcome.status === "done";
        if (task.step === "storyboard") hasStoryboard = outcome.status === "done";
      }
      if (outcome.status === "cancelled") break;
    }
    return { lessonId, statuses };
  },
});

function callLessonService(services, step, lessonId) {
  switch (step) {
    case "content":
      return services.generateLessonContent(lessonId);
    case "quiz":
      return services.generateLessonQuiz(lessonId);
    case "storyboard":
      return services.generateStoryboard(lessonId);
    case "narration":
      // force: false — unchanged scenes are cached by source hash; edited ones are re-voiced.
      // Some scenes failing still returns ok with a `failed` count: report it as a failure so
      // the instructor sees it (the voiced scenes are kept and reused on the next run).
      return Promise.resolve(services.generateLessonNarration(lessonId, { force: false })).then((r) =>
        r?.ok && r.failed > 0 ? { ok: false, reason: "unavailable" } : r,
      );
    default:
      return Promise.resolve({ ok: false, reason: "invalid" });
  }
}

export const finalExamStep = createStep({
  id: "final-exam",
  description: "Final exam over the whole course.",
  inputSchema: z.array(LessonResultSchema),
  outputSchema: RunOutputSchema,
  execute: async ({ requestContext, getInitData }) => {
    const { services, loadProject, loadLessons, control } = depsOf(requestContext);
    const { projectId, options } = getInitData();
    const done = () => ({ fatal: control.state.fatal, cancelled: control.state.cancelled });
    if (await control.shouldStop()) return done();

    const project = await loadProject(projectId);
    if (!project) return done();
    const task = planFinalExamTask(project, options);
    if (task.action === "skip") {
      control.skip(task);
      return done();
    }
    const lessons = await loadLessons(projectId);
    if (!lessons.some((l) => ready(l.contentStatus, l.content))) {
      control.skip(task, "blocked");
      return done();
    }
    await control.run(task, () => services.generateFinalExam(projectId));
    return done();
  },
});

export const buildFullCourseWorkflow = createWorkflow({
  id: "buildFullCourse",
  description: "AI Studio: brief, syllabus, lessons, quizzes, storyboards, narration and final exam.",
  inputSchema: RunInputSchema,
  outputSchema: RunOutputSchema,
})
  .then(briefStep)
  .then(syllabusStep)
  .foreach(lessonStep, { concurrency: lessonConcurrency() })
  .then(finalExamStep)
  .commit();

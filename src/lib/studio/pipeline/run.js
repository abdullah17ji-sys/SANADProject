import { RequestContext } from "@mastra/core/request-context";
import { PIPELINE_CONTEXT_KEY, buildFullCourseWorkflow } from "@/mastra/studio/pipeline/build-full-course";
import { pipelineServices } from "@/lib/studio/pipeline/services";
import { createPipelineControl } from "@/lib/studio/pipeline/control";
import { computeFinalStage, finalJobStatus, planPipeline, readPipelineOptions } from "@/lib/studio/pipeline/plan";
import { narrationCoverage } from "@/lib/studio/pipeline/overview";
import { getPipelineJob, listProjectMediaSummary, updatePipelineJob } from "@/lib/studio/pipeline/jobs";
import { getStudioProject, listStudioLessons, updateStudioProject } from "@/repositories/studio-repository";
import { hasElevenLabs } from "@/lib/studio/config";

/**
 * Runs the "buildFullCourse" workflow for one pipeline job, inside the request that started it
 * (the services need the instructor's cookies). Streams events through `emit`, mirrors progress
 * into the studio_jobs row so a reload can show it, and moves the project stage forward at the
 * end. Server-only.
 *
 * Events (one JSON object per NDJSON line):
 *   { type: "job", jobId, progress }
 *   { type: "plan", total, run, lessons, progress }
 *   { type: "task", id, step, lessonId?, lessonTitle?, status, reason?, progress }
 *   { type: "end", status: "succeeded" | "failed" | "cancelled", progress, stage, counts, failures, reason? }
 */

const JOB_WRITE_INTERVAL_MS = 1500;
const CANCEL_CHECK_INTERVAL_MS = 4000;

/** Serialized, throttled writes to the job row: the latest state wins, rows never go backwards. */
export function createJobWriter(jobId, { write = updatePipelineJob, intervalMs = JOB_WRITE_INTERVAL_MS } = {}) {
  let pending = null;
  let timer = null;
  let chain = Promise.resolve();

  const flush = () => {
    timer = null;
    if (!pending) return chain;
    const patch = pending;
    pending = null;
    chain = chain.then(() => write(jobId, patch)).catch(() => {});
    return chain;
  };

  return {
    push(patch) {
      pending = { ...pending, ...patch };
      if (!timer) timer = setTimeout(flush, intervalMs);
    },
    /** Write now (after anything queued) and wait for it. */
    async final(patch) {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = { ...pending, ...patch };
      await flush();
    },
  };
}

/** Plain-text line for the job row (the UI renders its own localized text from `result`). */
export function jobMessage(event) {
  if (!event) return "";
  return [event.step, event.lessonTitle, event.status, event.reason].filter(Boolean).join(" · ");
}

/** Cached check of the job row for a cancel coming from elsewhere (cancel button, other tab). */
function cancelChecker(jobId, getJob, intervalMs = CANCEL_CHECK_INTERVAL_MS) {
  let checkedAt = 0;
  let cancelled = false;
  return async () => {
    if (cancelled) return true;
    const now = Date.now();
    if (now - checkedAt < intervalMs) return false;
    checkedAt = now;
    const job = await getJob(jobId);
    cancelled = job?.status === "cancelled";
    return cancelled;
  };
}

/**
 * @param {{
 *   projectId: string,
 *   jobId: string,
 *   options?: object,
 *   signal?: AbortSignal,
 *   emit?: (event: object) => void,
 *   services?: typeof pipelineServices,
 *   capabilities?: { narration: boolean },
 *   repo?: { getProject, listLessons, updateProject, getJob, updateJob, listMedia },
 * }} input
 * @returns {Promise<{ status: string, progress: number, stage: string | null, counts: object }>}
 */
export async function runPipelineJob({
  projectId,
  jobId,
  options: rawOptions,
  signal,
  emit = () => {},
  services = pipelineServices,
  capabilities = { narration: hasElevenLabs() },
  repo = {},
}) {
  const r = {
    getProject: repo.getProject ?? getStudioProject,
    listLessons: repo.listLessons ?? listStudioLessons,
    updateProject: repo.updateProject ?? updateStudioProject,
    getJob: repo.getJob ?? getPipelineJob,
    updateJob: repo.updateJob ?? updatePipelineJob,
    listMedia: repo.listMedia ?? listProjectMediaSummary,
  };
  const options = readPipelineOptions(rawOptions);
  const writer = createJobWriter(jobId, { write: r.updateJob });
  const safeEmit = (event) => {
    try {
      emit(event);
    } catch {
      // Client gone; the job row still records progress.
    }
  };

  let control = null;
  try {
    const project = await r.getProject(projectId);
    if (!project) {
      await writer.final({ status: "failed", error: "not_found", message: "project not found" });
      safeEmit({ type: "end", status: "failed", reason: "not_found", progress: 0, stage: null, counts: {} });
      return { status: "failed", progress: 0, stage: null, counts: {} };
    }
    const lessons = await r.listLessons(projectId);
    const plan = planPipeline({ project, lessons, options, capabilities });

    control = createPipelineControl({
      tasks: plan.tasks,
      signal,
      isCancelled: cancelChecker(jobId, r.getJob),
      emit: (event) => {
        safeEmit(event);
        if (event.type === "task") {
          writer.push({
            progress: event.progress,
            message: jobMessage(event),
            result: { options, lastTask: event, counts: control?.summary().counts },
          });
        }
      },
    });

    safeEmit({ type: "job", jobId, progress: 0 });
    control.setPlan(plan.tasks);

    const requestContext = new RequestContext();
    requestContext.set(PIPELINE_CONTEXT_KEY, {
      services,
      capabilities,
      control,
      loadProject: r.getProject,
      loadLessons: r.listLessons,
    });
    const run = await buildFullCourseWorkflow.createRun();
    const result = await run.start({ inputData: { projectId, options }, requestContext });
    if (result.status !== "success") {
      console.error("[studio pipeline] workflow ended with", result.status, result.error);
      control.fail("unknown");
    }
  } catch (error) {
    console.error("[studio pipeline] run failed:", error);
    if (control) control.fail("unknown");
    else {
      await writer.final({ status: "failed", error: "unknown", message: "pipeline failed to start" });
      safeEmit({ type: "end", status: "failed", reason: "unknown", progress: 0, stage: null, counts: {} });
      return { status: "failed", progress: 0, stage: null, counts: {} };
    }
  }

  const summary = control.summary();
  const status = finalJobStatus(summary);
  const stage = await advanceStage(projectId, r);
  const progress = status === "succeeded" ? control.complete() : control.percent();
  const lastTask = control.state.last;

  await writer.final({
    status,
    progress,
    message: status === "succeeded" ? "completed" : status,
    error: summary.fatal ?? null,
    result: { options, lastTask, counts: summary.counts, failures: summary.failures, stage },
  });
  safeEmit({
    type: "end",
    status,
    progress,
    stage,
    counts: summary.counts,
    failures: summary.failures,
    ...(summary.fatal && { reason: summary.fatal }),
  });
  return { status, progress, stage, counts: summary.counts };
}

/** Move the project stage forward to match what now exists. Returns the stage (or null). */
async function advanceStage(projectId, r) {
  try {
    const [project, lessons, media] = await Promise.all([
      r.getProject(projectId),
      r.listLessons(projectId),
      r.listMedia(projectId),
    ]);
    if (!project) return null;
    const stage = computeFinalStage(project, lessons, narrationCoverage(lessons, media));
    if (stage !== project.stage) {
      const updated = await r.updateProject(projectId, { stage });
      if (!updated?.ok) return project.stage;
    }
    return stage;
  } catch (error) {
    console.error("[studio pipeline] stage update failed:", error);
    return null;
  }
}

import { FATAL_REASONS, createProgressTracker, tallyResults } from "@/lib/studio/pipeline/plan";

/**
 * Shared state of one pipeline run: runs tasks through the service contract, reports every
 * status change, tracks progress and decides when to stop (client gone, job cancelled, or a
 * fatal failure). The Mastra workflow steps receive it through the run's RequestContext.
 *
 * No I/O of its own: emit / isCancelled are injected by the runner.
 */

const ERROR_REASONS = new Set([
  "unauthenticated",
  "not_found",
  "invalid",
  "not_configured",
  "timeout",
  "unavailable",
  "invalid_output",
  "forbidden",
  "unknown",
]);

/** A service result (or thrown error) as a contract reason. */
export function reasonOf(resultOrError) {
  const raw = resultOrError?.reason ?? resultOrError?.kind;
  return ERROR_REASONS.has(raw) ? raw : "unknown";
}

/**
 * @param {{
 *   tasks?: object[],                      // initial (possibly estimated) plan
 *   emit?: (event: object) => void,        // NDJSON event sink
 *   signal?: AbortSignal,                  // aborted when the client goes away
 *   isCancelled?: () => Promise<boolean>,  // the job row was cancelled (other tab / cancel button)
 * }} input
 */
export function createPipelineControl({ tasks = [], emit = () => {}, signal, isCancelled } = {}) {
  const tracker = createProgressTracker(tasks);
  const results = new Map();
  const state = { fatal: null, cancelled: false, last: null };

  const send = (event) => {
    try {
      emit(event);
    } catch {
      // A broken sink (closed stream) must never break the run.
    }
  };

  function record(task, status, reason) {
    const terminal = status !== "running";
    if (terminal) results.set(task.id, { status, reason: reason ?? null, task });
    const progress = terminal ? tracker.finish(task.id) : tracker.percent();
    const event = {
      type: "task",
      id: task.id,
      step: task.step,
      ...(task.lessonId && { lessonId: task.lessonId, lessonTitle: task.lessonTitle ?? "" }),
      status,
      ...(reason && { reason }),
      progress,
    };
    state.last = event;
    send(event);
    return event;
  }

  async function shouldStop() {
    if (state.fatal || state.cancelled) return true;
    if (signal?.aborted) {
      state.cancelled = true;
      return true;
    }
    if (isCancelled) {
      try {
        if (await isCancelled()) state.cancelled = true;
      } catch {
        // Can't read the job row: keep going rather than drop the run.
      }
    }
    return state.cancelled;
  }

  return {
    state,
    tracker,
    shouldStop,
    /** Replace the plan (after the syllabus exists the lesson tasks are known). */
    setPlan(next) {
      tracker.setTasks(next);
      send({ type: "plan", progress: tracker.percent(), ...countPlan(next) });
    },
    /** Report a task that is not run; nothing is reported once the run is stopping. */
    skip(task, reason = task.reason ?? "exists") {
      if (state.fatal || state.cancelled) return { status: "cancelled" };
      record(task, "skipped", reason);
      return { status: "skipped", reason };
    },
    /**
     * Run one task. Never throws.
     * @param {object} task
     * @param {() => Promise<{ ok: boolean, reason?: string }>} fn a service contract call
     * @param {{ fatal?: boolean, softReasons?: string[] }} [opts]
     *   fatal: any failure stops the run (brief, syllabus).
     *   softReasons: reasons reported as "skipped" instead of failed (narration not_configured).
     */
    async run(task, fn, { fatal = false, softReasons = [] } = {}) {
      if (await shouldStop()) return { status: "cancelled" };
      record(task, "running");
      let result;
      try {
        result = await fn();
      } catch (error) {
        result = { ok: false, reason: reasonOf(error) };
      }
      if (result?.ok) {
        record(task, "done");
        return { status: "done", value: result };
      }
      const reason = reasonOf(result);
      if (softReasons.includes(reason)) {
        record(task, "skipped", reason);
        return { status: "skipped", reason };
      }
      record(task, "failed", reason);
      if (fatal || FATAL_REASONS.has(reason)) state.fatal = reason;
      return { status: "failed", reason };
    },
    /** Stop the run because of something outside a task. */
    fail(reason) {
      state.fatal = state.fatal ?? reason;
    },
    percent: () => tracker.percent(),
    complete: () => tracker.complete(),
    summary() {
      const list = [...results.values()];
      return {
        counts: tallyResults(list),
        fatal: state.fatal,
        cancelled: state.cancelled,
        failures: list
          .filter((r) => r.status === "failed")
          .slice(0, 30)
          .map((r) => ({
            id: r.task.id,
            step: r.task.step,
            ...(r.task.lessonId && { lessonId: r.task.lessonId, lessonTitle: r.task.lessonTitle ?? "" }),
            reason: r.reason,
          })),
      };
    },
  };
}

function countPlan(tasks) {
  const lessons = new Set(tasks.filter((t) => t.lessonId).map((t) => t.lessonId));
  return { total: tasks.length, run: tasks.filter((t) => t.action === "run").length, lessons: lessons.size };
}

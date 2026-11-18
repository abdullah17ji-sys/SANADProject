import { describe, expect, it } from "vitest";
import {
  DEFAULT_LESSON_ESTIMATE,
  STALE_JOB_MS,
  computeFinalStage,
  createProgressTracker,
  finalJobStatus,
  isActiveJob,
  jobDisplayStatus,
  planFinalExamTask,
  planLessonTasks,
  planPipeline,
  planProjectTasks,
  planSummary,
  readPipelineOptions,
  tallyResults,
} from "@/lib/studio/pipeline/plan";
import { createPipelineControl, reasonOf } from "@/lib/studio/pipeline/control";
import { createNdjsonParser, initialRunState, runReducer } from "@/lib/studio/pipeline/stream";

const defaults = readPipelineOptions();
const lesson = (id, extra = {}) => ({
  id,
  title: `Lesson ${id}`,
  content: null,
  contentStatus: "empty",
  quiz: null,
  quizStatus: "empty",
  storyboard: null,
  storyboardStatus: "empty",
  ...extra,
});
const readyLesson = (id) =>
  lesson(id, {
    content: {},
    contentStatus: "ready",
    quiz: {},
    quizStatus: "ready",
    storyboard: {},
    storyboardStatus: "ready",
  });

describe("readPipelineOptions", () => {
  it("fills every default (zod 4 prefault, not a bare default)", () => {
    expect(defaults).toEqual({
      regenerate: false,
      include: { content: true, quizzes: true, storyboard: true, narration: true, finalExam: true },
    });
    expect(readPipelineOptions({ include: { quizzes: false } }).include).toEqual({
      content: true,
      quizzes: false,
      storyboard: true,
      narration: true,
      finalExam: true,
    });
  });

  it("falls back to defaults on garbage", () => {
    expect(readPipelineOptions({ regenerate: "yes" })).toEqual(defaults);
  });
});

describe("planProjectTasks", () => {
  it("runs brief and syllabus for a fresh idea", () => {
    expect(planProjectTasks({}, defaults).map((t) => [t.id, t.action])).toEqual([
      ["brief", "run"],
      ["syllabus", "run"],
    ]);
  });

  it("keeps what exists unless regenerating", () => {
    const project = { brief: {}, syllabus: { modules: [{ lessons: [{}] }] } };
    expect(planProjectTasks(project, defaults, { lessonCount: 1 }).map((t) => t.action)).toEqual(["skip", "skip"]);
    expect(
      planProjectTasks(project, { ...defaults, regenerate: true }, { lessonCount: 1 }).map((t) => t.action),
    ).toEqual(["run", "run"]);
  });

  it("regenerates a syllabus that has no lesson rows", () => {
    const project = { brief: {}, syllabus: { modules: [{ lessons: [{}] }] } };
    expect(planProjectTasks(project, defaults, { lessonCount: 0 })[1].action).toBe("run");
  });
});

describe("planLessonTasks", () => {
  it("plans content -> quiz -> storyboard -> narration per lesson", () => {
    const [group] = planLessonTasks([lesson("a")], defaults, { narration: true });
    expect(group.tasks.map((t) => `${t.id}:${t.action}`)).toEqual([
      "content:a:run",
      "quiz:a:run",
      "storyboard:a:run",
      "narration:a:run",
    ]);
    expect(group.tasks[0]).toMatchObject({ lessonId: "a", lessonTitle: "Lesson a", step: "content" });
  });

  it("skips ready assets, but always re-checks narration (the voice service caches)", () => {
    const [group] = planLessonTasks([readyLesson("a")], defaults, { narration: true });
    expect(group.tasks.map((t) => [t.step, t.action, t.reason])).toEqual([
      ["content", "skip", "exists"],
      ["quiz", "skip", "exists"],
      ["storyboard", "skip", "exists"],
      ["narration", "run", undefined],
    ]);
  });

  it("re-runs derived assets when the content itself is regenerated or missing", () => {
    const stale = lesson("a", { quiz: {}, quizStatus: "ready", contentStatus: "failed" });
    const [group] = planLessonTasks([stale], defaults, { narration: true });
    expect(group.tasks[1]).toMatchObject({ step: "quiz", action: "run" });
  });

  it("treats a stuck 'generating' status as not done", () => {
    const [group] = planLessonTasks([lesson("a", { content: {}, contentStatus: "generating" })], defaults, {
      narration: true,
    });
    expect(group.tasks[0].action).toBe("run");
  });

  it("honours excluded steps and a missing ElevenLabs key", () => {
    const options = readPipelineOptions({ include: { quizzes: false, storyboard: false } });
    const [group] = planLessonTasks([lesson("a")], options, { narration: false });
    expect(group.tasks.map((t) => [t.step, t.action, t.reason])).toEqual([
      ["content", "run", undefined],
      ["quiz", "skip", "excluded"],
      ["storyboard", "skip", "excluded"],
      ["narration", "skip", "not_configured"],
    ]);
  });
});

describe("planFinalExamTask / planPipeline", () => {
  it("plans the final exam", () => {
    expect(planFinalExamTask({}, defaults).action).toBe("run");
    expect(planFinalExamTask({ finalExam: {} }, defaults)).toMatchObject({ action: "skip", reason: "exists" });
    expect(planFinalExamTask({}, readPipelineOptions({ include: { finalExam: false } })).reason).toBe("excluded");
  });

  it("estimates lessons before a syllabus exists", () => {
    const plan = planPipeline({ project: {}, lessons: [], options: {}, capabilities: { narration: true } });
    expect(plan.estimated).toBe(true);
    // brief + syllabus + 4 per estimated lesson + final exam
    expect(plan.tasks).toHaveLength(2 + DEFAULT_LESSON_ESTIMATE * 4 + 1);
    expect(planSummary(plan.tasks)).toEqual({ total: plan.tasks.length, run: plan.tasks.length, skip: 0 });
  });

  it("uses the real lessons when the syllabus exists", () => {
    const project = { brief: {}, syllabus: { modules: [{ lessons: [{}, {}] }] }, finalExam: {} };
    const plan = planPipeline({
      project,
      lessons: [readyLesson("a"), lesson("b")],
      options: {},
      capabilities: { narration: false },
    });
    expect(plan.estimated).toBe(false);
    expect(planSummary(plan.tasks)).toEqual({ total: 11, run: 3, skip: 8 });
  });
});

describe("createProgressTracker", () => {
  it("weights steps, never goes backwards and only reaches 100 when complete", () => {
    const tasks = planPipeline({ project: {}, lessons: [], options: {}, capabilities: { narration: true } }).tasks;
    const tracker = createProgressTracker(tasks);
    expect(tracker.percent()).toBe(0);
    const afterBrief = tracker.finish("brief");
    expect(afterBrief).toBeGreaterThan(0);
    // The real syllabus has just one lesson: the remaining plan is much smaller...
    const real = [
      tasks[0],
      tasks[1],
      ...planLessonTasks([lesson("x")], defaults, { narration: true })[0].tasks,
      planFinalExamTask({}, defaults),
    ];
    tracker.setTasks(real);
    const afterSyllabus = tracker.finish("syllabus");
    expect(afterSyllabus).toBeGreaterThan(afterBrief);
    for (const t of real) tracker.finish(t.id);
    expect(tracker.percent()).toBe(99);
    expect(tracker.complete()).toBe(100);
    expect(tracker.percent()).toBe(100);
  });

  it("does not drop when the plan grows", () => {
    const tracker = createProgressTracker([{ id: "a", step: "brief" }, { id: "b", step: "syllabus" }]);
    const p = tracker.finish("a");
    tracker.setTasks([...tracker.tasks, ...planLessonTasks([lesson("x"), lesson("y")], defaults, { narration: true }).flatMap((g) => g.tasks)]);
    expect(tracker.percent()).toBe(p);
  });
});

describe("computeFinalStage", () => {
  const all = (n, extra) => Array.from({ length: n }, (_, i) => ({ id: `l${i}`, ...extra }));
  const done = { contentStatus: "ready", quizStatus: "ready", storyboardStatus: "ready" };

  it("moves to content, media, ready from what exists", () => {
    const lessons = all(2, done);
    const voiced = { l0: { ready: 3, total: 3 }, l1: { ready: 2, total: 2 } };
    expect(computeFinalStage({ stage: "syllabus" }, all(2, { contentStatus: "ready" }))).toBe("content");
    expect(computeFinalStage({ stage: "syllabus" }, lessons, voiced)).toBe("media");
    expect(computeFinalStage({ stage: "syllabus", finalExam: {} }, lessons, voiced)).toBe("ready");
    // Narration incomplete: never media.
    expect(computeFinalStage({ stage: "syllabus", finalExam: {} }, lessons, { l0: { ready: 1, total: 3 } })).toBe(
      "content",
    );
  });

  it("never moves backwards and leaves published projects alone", () => {
    expect(computeFinalStage({ stage: "ready" }, all(1, { contentStatus: "failed" }))).toBe("ready");
    expect(computeFinalStage({ stage: "published", finalExam: {} }, all(1, done), { l0: { ready: 1, total: 1 } })).toBe(
      "published",
    );
    expect(computeFinalStage({ stage: "brief" }, [])).toBe("brief");
  });
});

describe("job helpers", () => {
  const now = Date.parse("2026-11-18T12:00:00Z");
  it("finds the final job status", () => {
    expect(finalJobStatus({ cancelled: true, fatal: "x" })).toBe("cancelled");
    expect(finalJobStatus({ cancelled: false, fatal: "timeout" })).toBe("failed");
    expect(finalJobStatus({ cancelled: false, fatal: null })).toBe("succeeded");
  });

  it("treats old running rows as interrupted", () => {
    const fresh = { status: "running", updatedAt: new Date(now - 1000).toISOString() };
    const stale = { status: "running", updatedAt: new Date(now - STALE_JOB_MS - 1).toISOString() };
    expect(isActiveJob(fresh, now)).toBe(true);
    expect(isActiveJob(stale, now)).toBe(false);
    expect(jobDisplayStatus(stale, now)).toBe("interrupted");
    expect(jobDisplayStatus({ status: "succeeded" }, now)).toBe("succeeded");
    expect(jobDisplayStatus(null)).toBeNull();
  });

  it("tallies results", () => {
    expect(tallyResults([{ status: "done" }, { status: "failed" }, { status: "done" }])).toEqual({
      done: 2,
      skipped: 0,
      failed: 1,
      cancelled: 0,
    });
  });
});

describe("createPipelineControl", () => {
  const task = { id: "content:a", step: "content", lessonId: "a", lessonTitle: "A", action: "run" };

  it("reports running then done with progress", async () => {
    const events = [];
    const control = createPipelineControl({ tasks: [task], emit: (e) => events.push(e) });
    const out = await control.run(task, async () => ({ ok: true }));
    expect(out.status).toBe("done");
    expect(events.map((e) => e.status)).toEqual(["running", "done"]);
    expect(events[1]).toMatchObject({ type: "task", lessonId: "a", lessonTitle: "A", progress: 99 });
  });

  it("maps failures, marks fatal reasons and stops further work", async () => {
    const control = createPipelineControl({ tasks: [task] });
    const out = await control.run(task, async () => ({ ok: false, reason: "not_configured" }));
    expect(out).toEqual({ status: "failed", reason: "not_configured" });
    expect(control.state.fatal).toBe("not_configured");
    const next = vi_fn();
    expect((await control.run({ ...task, id: "quiz:a" }, next)).status).toBe("cancelled");
    expect(next.calls).toBe(0);
    expect(control.summary().failures).toEqual([
      { id: "content:a", step: "content", lessonId: "a", lessonTitle: "A", reason: "not_configured" },
    ]);
  });

  it("keeps going after a non-fatal failure and treats soft reasons as skips", async () => {
    const control = createPipelineControl({ tasks: [task] });
    expect((await control.run(task, async () => ({ ok: false, reason: "timeout" }))).status).toBe("failed");
    expect(control.state.fatal).toBeNull();
    const soft = await control.run(
      { ...task, id: "narration:a", step: "narration" },
      async () => ({ ok: false, reason: "not_configured" }),
      { softReasons: ["not_configured"] },
    );
    expect(soft).toEqual({ status: "skipped", reason: "not_configured" });
    expect(control.state.fatal).toBeNull();
  });

  it("stops on abort or a cancelled job row", async () => {
    const abort = new AbortController();
    abort.abort();
    expect(await createPipelineControl({ signal: abort.signal }).shouldStop()).toBe(true);
    expect(await createPipelineControl({ isCancelled: async () => true }).shouldStop()).toBe(true);
    expect(await createPipelineControl({ isCancelled: async () => { throw new Error("db"); } }).shouldStop()).toBe(false);
  });

  it("maps thrown errors to contract reasons", () => {
    expect(reasonOf({ kind: "timeout" })).toBe("timeout");
    expect(reasonOf({ reason: "weird" })).toBe("unknown");
    expect(reasonOf(undefined)).toBe("unknown");
  });
});

function vi_fn() {
  const f = async () => {
    f.calls++;
    return { ok: true };
  };
  f.calls = 0;
  return f;
}

describe("stream helpers", () => {
  it("parses NDJSON split across chunks and ignores junk", () => {
    const events = [];
    const parser = createNdjsonParser((e) => events.push(e));
    parser.push('{"type":"job","jobId":"j"}\n{"type":"ta');
    parser.push('sk","id":"brief"}\nnot json\n');
    parser.push('{"type":"end"}');
    parser.flush();
    expect(events.map((e) => e.type)).toEqual(["job", "task", "end"]);
  });

  it("reduces a run into progress, current task and a deduplicated log", () => {
    let s = runReducer(initialRunState, { type: "start" });
    expect(s.phase).toBe("starting");
    s = runReducer(s, { type: "job", jobId: "j" });
    s = runReducer(s, { type: "plan", total: 3, run: 3, lessons: 1, progress: 0 });
    s = runReducer(s, { type: "task", id: "brief", step: "brief", status: "running", progress: 0 });
    expect(s.current).toMatchObject({ id: "brief" });
    s = runReducer(s, { type: "task", id: "brief", step: "brief", status: "done", progress: 20 });
    expect(s.log).toHaveLength(1);
    expect(s.log[0].status).toBe("done");
    expect(s.current).toBeNull();
    s = runReducer(s, { type: "task", id: "x", step: "quiz", status: "done", progress: 10 });
    expect(s.progress).toBe(20);
    s = runReducer(s, { type: "cancel" });
    expect(s.phase).toBe("cancelling");
    s = runReducer(s, { type: "ping" });
    s = runReducer(s, { type: "end", status: "cancelled", progress: 40, counts: { done: 2 } });
    expect(s).toMatchObject({ phase: "finished", progress: 40, end: { status: "cancelled" } });
    expect(runReducer(s, { type: "end", status: "succeeded" }).progress).toBe(100);
  });

  it("returns to idle on an error before the job exists", () => {
    const s = runReducer(runReducer(initialRunState, { type: "start" }), { type: "error", code: "busy" });
    expect(s).toMatchObject({ phase: "idle", error: "busy" });
  });
});

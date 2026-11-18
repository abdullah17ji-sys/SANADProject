import { describe, expect, it, vi } from "vitest";

// The service contract modules are written by other features; the runner gets fakes injected.
vi.mock("@/lib/studio/pipeline/services", () => ({ pipelineServices: {} }));
vi.mock("@/repositories/studio-repository", () => ({
  studioSession: vi.fn(),
  studioFailure: vi.fn(),
  getStudioProject: vi.fn(),
  listStudioLessons: vi.fn(),
  updateStudioProject: vi.fn(),
}));
vi.mock("@/lib/studio/config", () => ({ hasElevenLabs: () => false, hasOpenRouter: () => true }));

import { createJobWriter, jobMessage, runPipelineJob } from "@/lib/studio/pipeline/run";
import { LESSON_CONCURRENCY } from "@/lib/studio/pipeline/plan";

// The fixture course has 3 lessons; at most LESSON_CONCURRENCY of them run at once.
const IN_FLIGHT = Math.min(3, LESSON_CONCURRENCY);

const PROJECT = "11111111-1111-4111-8111-111111111111";

/** In-memory project + lessons that the fake services mutate like the real ones would. */
function world({ brief = null, syllabus = null, lessons = [], finalExam = null, stage = "idea" } = {}) {
  const db = {
    project: { id: PROJECT, idea: "Intro to SQL", stage, brief, syllabus, finalExam },
    lessons: lessons.map((l, i) => ({
      id: `l${i + 1}`,
      title: `Lesson ${i + 1}`,
      content: null,
      contentStatus: "empty",
      quiz: null,
      quizStatus: "empty",
      storyboard: null,
      storyboardStatus: "empty",
      ...l,
    })),
    media: [],
    job: { id: "job-1", status: "running" },
    jobWrites: [],
  };
  const lesson = (id) => db.lessons.find((l) => l.id === id);
  const calls = [];
  const log = (name, ...args) => calls.push([name, ...args]);
  const services = {
    generateBrief: vi.fn(async (id) => {
      log("brief", id);
      db.project.brief = { title: "SQL" };
      return { ok: true, brief: db.project.brief, project: db.project };
    }),
    generateSyllabus: vi.fn(async (id) => {
      log("syllabus", id);
      db.project.syllabus = { modules: [{ id: "m1", lessons: [{ id: "a" }, { id: "b" }, { id: "c" }] }] };
      db.lessons = ["a", "b", "c"].map((k, i) => ({
        id: `l${i + 1}`,
        title: `Lesson ${k}`,
        content: null,
        contentStatus: "empty",
        quiz: null,
        quizStatus: "empty",
        storyboard: null,
        storyboardStatus: "empty",
      }));
      return { ok: true, syllabus: db.project.syllabus };
    }),
    generateLessonContent: vi.fn(async (id) => {
      log("content", id);
      Object.assign(lesson(id), { content: { markdown: "x" }, contentStatus: "ready" });
      return { ok: true, lesson: lesson(id) };
    }),
    generateLessonQuiz: vi.fn(async (id) => {
      log("quiz", id);
      Object.assign(lesson(id), { quiz: { questions: [] }, quizStatus: "ready" });
      return { ok: true, lesson: lesson(id) };
    }),
    generateStoryboard: vi.fn(async (id) => {
      log("storyboard", id);
      Object.assign(lesson(id), { storyboard: { scenes: [{ id: "s1" }] }, storyboardStatus: "ready" });
      return { ok: true, lesson: lesson(id) };
    }),
    generateLessonNarration: vi.fn(async (id, opts) => {
      log("narration", id, opts);
      db.media.push({ lessonId: id, kind: "narration", sceneId: "s1", status: "ready" });
      return { ok: true, media: [] };
    }),
    generateFinalExam: vi.fn(async (id) => {
      log("finalExam", id);
      db.project.finalExam = { questions: [] };
      return { ok: true, finalExam: db.project.finalExam };
    }),
  };
  const repo = {
    getProject: vi.fn(async () => ({ ...db.project })),
    listLessons: vi.fn(async () => db.lessons.map((l) => ({ ...l }))),
    updateProject: vi.fn(async (_id, patch) => {
      Object.assign(db.project, patch);
      return { ok: true, project: db.project };
    }),
    getJob: vi.fn(async () => ({ ...db.job })),
    updateJob: vi.fn(async (_id, patch) => {
      db.jobWrites.push(patch);
      return { ok: true };
    }),
    listMedia: vi.fn(async () => db.media),
  };
  return { db, services, repo, calls };
}

async function run(w, extra = {}) {
  const events = [];
  const result = await runPipelineJob({
    projectId: PROJECT,
    jobId: "job-1",
    services: w.services,
    repo: w.repo,
    capabilities: { narration: true },
    emit: (e) => events.push(e),
    ...extra,
  });
  return { result, events };
}

describe("runPipelineJob (buildFullCourse workflow)", () => {
  it("builds a whole course from an idea, in order, and marks the project ready", async () => {
    const w = world();
    const { result, events } = await run(w);

    expect(result.status).toBe("succeeded");
    expect(result.progress).toBe(100);
    expect(result.stage).toBe("ready");
    expect(w.db.project.stage).toBe("ready");

    const steps = w.calls.map((c) => c[0]);
    expect(steps[0]).toBe("brief");
    expect(steps[1]).toBe("syllabus");
    expect(steps.at(-1)).toBe("finalExam");
    // Every lesson: content before quiz before storyboard before narration.
    for (const id of ["l1", "l2", "l3"]) {
      const order = w.calls.filter((c) => c[1] === id).map((c) => c[0]);
      expect(order).toEqual(["content", "quiz", "storyboard", "narration"]);
    }
    expect(w.services.generateLessonNarration).toHaveBeenCalledWith("l1", { force: false });

    expect(events[0]).toMatchObject({ type: "job", jobId: "job-1" });
    const end = events.at(-1);
    expect(end).toMatchObject({ type: "end", status: "succeeded", progress: 100, stage: "ready" });
    expect(end.counts).toMatchObject({ done: 15, failed: 0 });

    const progress = events.filter((e) => e.type === "task").map((e) => e.progress);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(Math.max(...progress)).toBeLessThan(100);

    const last = w.db.jobWrites.at(-1);
    expect(last).toMatchObject({ status: "succeeded", progress: 100 });
    expect(last.result.counts.done).toBe(15);
  });

  it("runs at most LESSON_CONCURRENCY lessons at the same time", async () => {
    const w = world();
    let active = 0;
    let peak = 0;
    const slow = w.services.generateLessonContent.getMockImplementation();
    w.services.generateLessonContent.mockImplementation(async (id) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 15));
      active--;
      return slow(id);
    });
    await run(w);
    expect(peak).toBe(IN_FLIGHT);
  });

  it("skips what already exists and narration when ElevenLabs is not configured", async () => {
    const w = world({
      brief: { title: "SQL" },
      syllabus: { modules: [{ id: "m1", lessons: [{ id: "a" }] }] },
      lessons: [{ content: { markdown: "x" }, contentStatus: "ready" }],
      stage: "syllabus",
    });
    const { result, events } = await run(w, { capabilities: { narration: false } });

    expect(w.services.generateBrief).not.toHaveBeenCalled();
    expect(w.services.generateSyllabus).not.toHaveBeenCalled();
    expect(w.services.generateLessonContent).not.toHaveBeenCalled();
    expect(w.services.generateLessonNarration).not.toHaveBeenCalled();
    expect(w.services.generateLessonQuiz).toHaveBeenCalledWith("l1");
    const narration = events.find((e) => e.type === "task" && e.step === "narration");
    expect(narration).toMatchObject({ status: "skipped", reason: "not_configured" });
    expect(result.status).toBe("succeeded");
    // No narration -> media never complete -> content stage only.
    expect(result.stage).toBe("content");
  });

  it("keeps going when one lesson fails and blocks what depended on it", async () => {
    const w = world();
    const ok = w.services.generateLessonContent.getMockImplementation();
    w.services.generateLessonContent.mockImplementation(async (id) =>
      id === "l2" ? { ok: false, reason: "invalid_output" } : ok(id),
    );
    const { result, events } = await run(w);

    expect(result.status).toBe("succeeded");
    expect(w.services.generateLessonQuiz).not.toHaveBeenCalledWith("l2");
    const l2 = events.filter((e) => e.type === "task" && e.lessonId === "l2" && e.status !== "running");
    expect(l2.map((e) => [e.step, e.status, e.reason])).toEqual([
      ["content", "failed", "invalid_output"],
      ["quiz", "skipped", "blocked"],
      ["storyboard", "skipped", "blocked"],
      ["narration", "skipped", "blocked"],
    ]);
    expect(events.at(-1).failures).toEqual([
      expect.objectContaining({ step: "content", lessonId: "l2", reason: "invalid_output" }),
    ]);
    // Not every lesson has content: the stage does not move (the fakes never set it).
    expect(result.stage).toBe("idea");
    expect(w.services.generateFinalExam).toHaveBeenCalled();
  });

  it("reports narration with some failed scenes as a failure without stopping", async () => {
    const w = world();
    w.services.generateLessonNarration.mockResolvedValue({ ok: true, media: [], failed: 1, generated: 2 });
    const { result, events } = await run(w);
    expect(result.status).toBe("succeeded");
    const narration = events.filter((e) => e.type === "task" && e.step === "narration" && e.status === "failed");
    expect(narration).toHaveLength(3);
    expect(narration[0].reason).toBe("unavailable");
    expect(w.services.generateFinalExam).toHaveBeenCalled();
  });

  it("stops everything when the brief cannot be generated", async () => {
    const w = world();
    w.services.generateBrief.mockResolvedValue({ ok: false, reason: "not_configured" });
    const { result, events } = await run(w);

    expect(result.status).toBe("failed");
    expect(w.services.generateSyllabus).not.toHaveBeenCalled();
    expect(w.services.generateFinalExam).not.toHaveBeenCalled();
    expect(events.at(-1)).toMatchObject({ type: "end", status: "failed", reason: "not_configured" });
    expect(w.db.jobWrites.at(-1)).toMatchObject({ status: "failed", error: "not_configured" });
  });

  it("treats a thrown StudioAIError like a failed result", async () => {
    const w = world();
    w.services.generateSyllabus.mockRejectedValue(Object.assign(new Error("slow"), { kind: "timeout" }));
    const { result, events } = await run(w);
    expect(result.status).toBe("failed");
    expect(events.find((e) => e.step === "syllabus" && e.status === "failed").reason).toBe("timeout");
  });

  it("stops scheduling new work when the client goes away", async () => {
    const w = world();
    const abort = new AbortController();
    const ok = w.services.generateLessonContent.getMockImplementation();
    w.services.generateLessonContent.mockImplementation(async (id) => {
      abort.abort();
      return ok(id);
    });
    const { result, events } = await run(w, { signal: abort.signal });

    expect(result.status).toBe("cancelled");
    // The lessons already in flight finish their current step; nothing new starts.
    expect(w.services.generateLessonContent).toHaveBeenCalledTimes(IN_FLIGHT);
    expect(w.services.generateLessonQuiz).not.toHaveBeenCalled();
    expect(w.services.generateFinalExam).not.toHaveBeenCalled();
    expect(events.at(-1)).toMatchObject({ type: "end", status: "cancelled" });
    expect(w.db.jobWrites.at(-1).status).toBe("cancelled");
  });

  it("stops when the job row is cancelled from elsewhere", async () => {
    const w = world();
    w.db.job.status = "cancelled";
    const { result } = await run(w);
    expect(result.status).toBe("cancelled");
    expect(w.services.generateBrief).not.toHaveBeenCalled();
  });

  it("fails cleanly when the project is gone", async () => {
    const w = world();
    w.repo.getProject.mockResolvedValue(null);
    const { result, events } = await run(w);
    expect(result.status).toBe("failed");
    expect(events.at(-1)).toMatchObject({ type: "end", reason: "not_found" });
  });

  it("survives a broken event sink", async () => {
    const w = world();
    const { result } = await run(w, {
      emit: () => {
        throw new Error("stream closed");
      },
    });
    expect(result.status).toBe("succeeded");
  });
});

describe("createJobWriter", () => {
  it("coalesces writes and flushes the final state in order", async () => {
    vi.useFakeTimers();
    try {
      const writes = [];
      const writer = createJobWriter("j", { write: async (_id, p) => writes.push(p), intervalMs: 1000 });
      writer.push({ progress: 10 });
      writer.push({ progress: 20, message: "a" });
      await vi.advanceTimersByTimeAsync(1000);
      expect(writes).toEqual([{ progress: 20, message: "a" }]);
      writer.push({ progress: 30 });
      await writer.final({ status: "succeeded", progress: 100 });
      expect(writes.at(-1)).toEqual({ progress: 100, status: "succeeded" });
      expect(writes).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("formats a short job message", () => {
    expect(jobMessage({ step: "quiz", lessonTitle: "Joins", status: "failed", reason: "timeout" })).toBe(
      "quiz · Joins · failed · timeout",
    );
    expect(jobMessage(null)).toBe("");
  });
});

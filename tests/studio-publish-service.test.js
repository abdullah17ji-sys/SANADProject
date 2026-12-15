import { beforeEach, describe, expect, it, vi } from "vitest";

// The real repositories need a request (cookies) and Supabase; the service gets fakes via deps.
vi.mock("@/repositories/studio-repository", () => ({
  studioSession: vi.fn(),
  getStudioProject: vi.fn(),
  listStudioLessons: vi.fn(),
  updateStudioProject: vi.fn(),
  studioFailure: () => ({ ok: false, reason: "unknown" }),
  STUDIO_BUCKET: "studio-media",
}));
vi.mock("@/lib/ai/rag/trigger", () => ({ scheduleIngestion: vi.fn() }));

import { publishProject } from "@/lib/studio/publish/service";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const ACADEMY = "22222222-2222-4222-8222-222222222222";
const OTHER_ACADEMY = "33333333-3333-4333-8333-333333333333";

let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;

const brief = {
  title: "Intro to SQL",
  subtitle: "Query data with confidence",
  description: "Learn SELECT, JOIN and GROUP BY.",
  audience: "Analysts",
  level: "beginner",
  outcomes: ["Write queries", "Join tables"],
  estimatedHours: 3,
  category: "Data",
};

const syllabus = (lessons = ["l1", "l2", "l3"]) => ({
  modules: [
    {
      id: "m1",
      title: "Basics",
      lessons: lessons
        .filter((k) => k !== "l3")
        .map((id) => ({ id, title: `Lesson ${id}`, durationMinutes: 10 })),
    },
    ...(lessons.includes("l3")
      ? [{ id: "m2", title: "Joins", lessons: [{ id: "l3", title: "Lesson l3", durationMinutes: 10 }] }]
      : []),
  ],
});

const content = (text = "Body text.") => ({
  markdown: `## Section\n\n${text}`,
  keyPoints: ["One"],
  summary: "Sum.",
  readingMinutes: 5,
});

const quiz = (title = "Check") => ({
  title,
  questions: [
    { id: "q1", type: "mcq", prompt: "Pick A", options: ["A", "B", "C"], answerIndex: 0, explanation: "A." },
    { id: "q2", type: "true_false", prompt: "SQL?", options: ["True", "False"], answerIndex: 0, explanation: "Yes." },
  ],
});

/** In-memory stand-in for createPublishRepository(s). */
function fakeDb() {
  const db = {
    academies: [{ id: ACADEMY, name: "My Academy" }],
    courses: new Map(),
    materials: new Map(),
    quizzes: new Map(),
    questions: new Map(), // quizId -> rows
    files: new Set(),
    jobs: [],
    videos: [{ id: "media-1", lessonId: "row-l1", storagePath: `${PROJECT}/videos/l1.mp4`, mimeType: "video/mp4", sizeBytes: 1000, updatedAt: "2026-11-18T00:00:00Z" }],
    copyFails: null,
    failInsertMaterialAfter: Infinity,
    calls: { uploads: 0, copies: 0 },
  };
  let inserts = 0;
  db.repo = {
    listAcademies: async () => db.academies,
    listReadyVideos: async () => db.videos,
    latestPublishJob: async () => db.jobs.at(-1) ?? null,
    latestMappingJob: async (_p, courseId) =>
      [...db.jobs].reverse().find((j) => j.result?.courseId === courseId) ?? null,
    createPublishJob: async () => {
      const job = { id: uuid(), status: "running", progress: 0, updatedAt: new Date().toISOString(), result: null };
      db.jobs.push(job);
      return { ok: true, job };
    },
    updatePublishJob: async (id, patch) => {
      Object.assign(db.jobs.find((j) => j.id === id), patch);
      return { ok: true };
    },
    getCourse: async (id) => db.courses.get(id) ?? null,
    insertCourse: async (row) => {
      const id = uuid();
      db.courses.set(id, { id, ...row, status: "draft" });
      return { ok: true, id };
    },
    updateCourse: async (id, fields) => {
      Object.assign(db.courses.get(id), fields);
      return { ok: true };
    },
    courseMaterialPaths: async (courseId) =>
      new Map([...db.materials.values()].filter((m) => m.courseId === courseId).map((m) => [m.id, m.path])),
    uploadCourseFile: async (path, body, type) => {
      db.calls.uploads++;
      expect(Buffer.isBuffer(body)).toBe(true);
      expect(type).toContain("presentationml");
      db.files.add(path);
      return { ok: true };
    },
    copyStudioFileToCourse: async (_src, dest) => {
      db.calls.copies++;
      if (db.copyFails) return { ok: false, reason: db.copyFails };
      db.files.add(dest);
      return { ok: true, sizeBytes: null };
    },
    removeCourseFiles: async (paths) => paths.forEach((p) => db.files.delete(p)),
    insertMaterial: async (row) => {
      if (++inserts > db.failInsertMaterialAfter) throw new Error("boom");
      const id = uuid();
      db.materials.set(id, { id, ...row });
      return { ok: true, id };
    },
    replaceMaterialFile: async (id, _courseId, row) => {
      Object.assign(db.materials.get(id), row);
      return { ok: true };
    },
    updateMaterialMeta: async (id, _courseId, meta) => {
      Object.assign(db.materials.get(id), meta);
      return { ok: true };
    },
    deleteMaterials: async (_courseId, ids) => {
      for (const id of ids) {
        db.files.delete(db.materials.get(id)?.path);
        db.materials.delete(id);
      }
      return { ok: true };
    },
    courseQuizIds: async (courseId) =>
      new Set([...db.quizzes.values()].filter((q) => q.courseId === courseId).map((q) => q.id)),
    insertQuiz: async (row) => {
      const id = uuid();
      db.quizzes.set(id, { id, ...row, status: "draft" });
      return { ok: true, id };
    },
    updateQuiz: async (id, _c, meta) => {
      Object.assign(db.quizzes.get(id), meta);
      return { ok: true };
    },
    setQuizStatus: async (id, _c, status) => {
      db.quizzes.get(id).status = status;
      return { ok: true };
    },
    replaceQuizQuestions: async (id, rows) => {
      db.questions.set(id, rows);
      return { ok: true };
    },
    deleteQuizzes: async (_c, ids) => {
      ids.forEach((id) => db.quizzes.delete(id));
      return { ok: true };
    },
  };
  return db;
}

function setup({ project: projectPatch = {}, lessons: lessonKeys = ["l1", "l2", "l3"] } = {}) {
  const db = fakeDb();
  const state = {
    project: {
      id: PROJECT,
      title: "",
      idea: "SQL",
      language: "en",
      academyId: null,
      brief,
      syllabus: syllabus(lessonKeys),
      finalExam: quiz("Final"),
      settings: {},
      stage: "ready",
      courseId: null,
      ...projectPatch,
    },
    lessons: lessonKeys.map((key, i) => ({
      id: `row-${key}`,
      lessonKey: key,
      moduleKey: key === "l3" ? "m2" : "m1",
      position: i,
      content: content(),
      quiz: quiz(`Quiz ${key}`),
    })),
  };
  const ingested = [];
  const deps = {
    session: async () => ({ supabase: {}, user: { id: "u1" } }),
    repository: () => db.repo,
    getProject: async () => state.project,
    listLessons: async () => state.lessons,
    updateProject: async (_id, patch) => {
      Object.assign(state.project, patch);
      return { ok: true, project: state.project };
    },
    buildDeck: async () => ({ buffer: Buffer.from("pptx"), slideCount: 3 }),
    randomId: uuid,
    now: () => new Date(),
    scheduleIngestion: async (id) => ingested.push(id),
  };
  return { db, state, deps, ingested };
}

beforeEach(() => {
  seq = 0;
});

describe("publishProject", () => {
  it("creates a draft course with materials in syllabus order, quizzes and final exam", async () => {
    const { db, state, deps, ingested } = setup();
    const result = await publishProject(PROJECT, {}, deps);

    expect(result).toMatchObject({ ok: true, created: true });
    const course = db.courses.get(result.courseId);
    expect(course).toMatchObject({ academyId: ACADEMY, title: "Intro to SQL", category: "Data", status: "draft" });
    expect(course.description).toContain("Query data with confidence");
    expect(course.description).toContain("• Join tables");

    const materials = [...db.materials.values()].sort((a, b) => a.order - b.order);
    expect(materials.map((m) => [m.title, m.type])).toEqual([
      ["1.1 Lesson l1", "video"],
      ["1.1 Lesson l1 — Lesson notes", "presentation"],
      ["1.2 Lesson l2 — Lesson notes", "presentation"],
      ["2.1 Lesson l3 — Lesson notes", "presentation"],
    ]);
    for (const m of materials) {
      expect(m.path).toMatch(new RegExp(`^${result.courseId}/[A-Za-z0-9-]{1,64}\\.(mp4|pptx)$`));
      expect(db.files.has(m.path)).toBe(true);
    }
    expect(materials[0]).toMatchObject({ mimeType: "video/mp4", sizeBytes: 1000 });
    expect(ingested).toHaveLength(4);

    const quizzes = [...db.quizzes.values()];
    expect(quizzes.map((q) => q.title).sort()).toEqual(["Final exam: Final", "Quiz 1.1: Quiz l1", "Quiz 1.2: Quiz l2", "Quiz 2.1: Quiz l3"]);
    expect(quizzes.every((q) => q.status === "published" && q.duration === 5)).toBe(true);
    const rows = db.questions.get(quizzes[0].id);
    expect(rows[0]).toEqual({ type: "mcq", difficulty: "medium", question_text: "Pick A", options: ["A", "B", "C"], correct_answer: "A", order: 0 });
    expect(rows[1]).toMatchObject({ type: "mcq", options: ["True", "False"], correct_answer: "True", order: 1 });

    expect(state.project).toMatchObject({ courseId: result.courseId, stage: "published", academyId: ACADEMY });
    expect(state.project.publishedAt).toBeTruthy();
    const job = db.jobs.at(-1);
    expect(job).toMatchObject({ status: "succeeded", progress: 100 });
    expect(job.result.lessons.l1).toMatchObject({ videoMaterialId: expect.any(String), textMaterialId: expect.any(String), quizId: expect.any(String) });
    expect(job.result.finalExam.quizId).toEqual(expect.any(String));
  });

  it("re-publishing without changes touches no files and duplicates nothing", async () => {
    const { db, deps } = setup();
    const first = await publishProject(PROJECT, {}, deps);
    const before = { materials: db.materials.size, quizzes: db.quizzes.size, uploads: db.calls.uploads, copies: db.calls.copies };

    const second = await publishProject(PROJECT, {}, deps);
    expect(second).toMatchObject({ ok: true, created: false, courseId: first.courseId });
    expect(db.materials.size).toBe(before.materials);
    expect(db.quizzes.size).toBe(before.quizzes);
    expect(db.calls.uploads).toBe(before.uploads);
    expect(db.calls.copies).toBe(before.copies);
    expect(second.summary.materials).toEqual({ created: 0, updated: 0, unchanged: 4, removed: 0 });
    expect(second.summary.quizzes).toEqual({ created: 0, updated: 0, unchanged: 4, removed: 0 });
  });

  it("replaces a changed lesson in place (same material id, new file, old file removed)", async () => {
    const { db, state, deps } = setup();
    await publishProject(PROJECT, {}, deps);
    const mapping = db.jobs.at(-1).result.lessons.l2;
    const oldPath = db.materials.get(mapping.textMaterialId).path;

    state.lessons[1].content = content("Rewritten body.");
    state.lessons[1].quiz = quiz("New quiz");
    const result = await publishProject(PROJECT, {}, deps);

    expect(result.summary.materials).toMatchObject({ updated: 1, unchanged: 3, created: 0 });
    expect(result.summary.quizzes).toMatchObject({ updated: 1, unchanged: 3 });
    const material = db.materials.get(mapping.textMaterialId);
    expect(material.path).not.toBe(oldPath);
    expect(db.files.has(oldPath)).toBe(false);
    expect(db.files.has(material.path)).toBe(true);
    expect(db.quizzes.get(mapping.quizId).title).toBe("Quiz 1.2: New quiz");
  });

  it("removes what it published for lessons that left the syllabus", async () => {
    const { db, state, deps } = setup();
    await publishProject(PROJECT, {}, deps);
    const gone = db.jobs.at(-1).result.lessons.l3;

    state.project.syllabus = syllabus(["l1", "l2"]);
    state.lessons = state.lessons.filter((l) => l.lessonKey !== "l3");
    const result = await publishProject(PROJECT, {}, deps);

    expect(result.summary.materials.removed).toBe(1);
    expect(result.summary.quizzes.removed).toBe(1);
    expect(db.materials.has(gone.textMaterialId)).toBe(false);
    expect(db.quizzes.has(gone.quizId)).toBe(false);
  });

  it("keeps earlier items when an option is switched off, and skips new ones", async () => {
    const { db, deps } = setup();
    await publishProject(PROJECT, {}, deps);
    const result = await publishProject(PROJECT, { includeVideos: false, includeQuizzes: false }, deps);
    expect(result.ok).toBe(true);
    expect(db.materials.size).toBe(4);
    expect(db.quizzes.size).toBe(4);

    const fresh = setup();
    await publishProject(PROJECT, { includeVideos: false, includeQuizzes: false, includeFinalExam: false }, fresh.deps);
    expect([...fresh.db.materials.values()].every((m) => m.type === "presentation")).toBe(true);
    expect(fresh.db.quizzes.size).toBe(0);
  });

  it("creates new quizzes as drafts when publishQuizzes is off", async () => {
    const { db, deps } = setup();
    await publishProject(PROJECT, { publishQuizzes: false }, deps);
    expect([...db.quizzes.values()].every((q) => q.status === "draft")).toBe(true);
  });

  it("reports a video that cannot be copied and still publishes the rest", async () => {
    const { db, deps } = setup();
    db.copyFails = "too_large";
    const result = await publishProject(PROJECT, {}, deps);
    expect(result.ok).toBe(true);
    expect(result.summary.warnings).toEqual([{ lessonKey: "l1", item: "video", reason: "too_large" }]);
    expect([...db.materials.values()].some((m) => m.type === "video")).toBe(false);
    expect(db.files.size).toBe(3);
  });

  it("keeps a partial mapping when it fails, so the retry does not duplicate", async () => {
    const { db, state, deps } = setup();
    db.failInsertMaterialAfter = 2;
    const failed = await publishProject(PROJECT, {}, deps);
    expect(failed).toMatchObject({ ok: false, reason: "unknown", courseId: expect.any(String) });
    expect(db.jobs.at(-1)).toMatchObject({ status: "failed" });
    expect(state.project.courseId).toBe(failed.courseId);
    expect(state.project.stage).toBe("ready");

    db.failInsertMaterialAfter = Infinity;
    const retry = await publishProject(PROJECT, {}, deps);
    expect(retry).toMatchObject({ ok: true, created: false, courseId: failed.courseId });
    expect(db.courses.size).toBe(1);
    expect(db.materials.size).toBe(4);
    expect(db.quizzes.size).toBe(4);
  });

  it("refuses without an academy, or with someone else's", async () => {
    const none = setup();
    none.db.academies = [];
    expect(await publishProject(PROJECT, {}, none.deps)).toEqual({ ok: false, reason: "forbidden", detail: "no_academy" });

    const other = setup();
    expect(await publishProject(PROJECT, { academyId: OTHER_ACADEMY }, other.deps)).toEqual({
      ok: false,
      reason: "forbidden",
      detail: "academy",
    });
    expect(other.db.courses.size).toBe(0);
  });

  it("uses the chosen academy for a new course", async () => {
    const { db, deps } = setup();
    db.academies.push({ id: OTHER_ACADEMY, name: "Second" });
    const result = await publishProject(PROJECT, { academyId: OTHER_ACADEMY }, deps);
    expect(db.courses.get(result.courseId).academyId).toBe(OTHER_ACADEMY);
  });

  it("validates input, session, ownership and readiness", async () => {
    const { deps } = setup();
    expect(await publishProject("nope", {}, deps)).toEqual({ ok: false, reason: "invalid" });
    expect(await publishProject(PROJECT, { includeVideos: "yes" }, deps)).toEqual({ ok: false, reason: "invalid" });
    expect(await publishProject(PROJECT, {}, { ...deps, session: async () => null })).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
    expect(await publishProject(PROJECT, {}, { ...deps, getProject: async () => null })).toEqual({
      ok: false,
      reason: "not_found",
    });
    const noSyllabus = setup({ project: { syllabus: null } });
    expect(await publishProject(PROJECT, {}, noSyllabus.deps)).toEqual({ ok: false, reason: "invalid", detail: "not_ready" });
  });

  it("publishes without a brief (lesson-by-lesson course)", async () => {
    const { db, deps } = setup({ project: { brief: null, title: "Quick course" } });
    const result = await publishProject(PROJECT, {}, deps);
    expect(result).toMatchObject({ ok: true, created: true });
    expect(db.courses.get(result.courseId).title).toBe("Quick course");
  });

  it("adds lessons to a linked course without renaming it, after its own materials", async () => {
    const COURSE = "7c1f0e2a-5b7d-4c4e-9f3a-1a2b3c4d5e6f";
    const { db, deps } = setup({ project: { courseId: COURSE, settings: { origin: { kind: "existing" } } } });
    db.courses.set(COURSE, { id: COURSE, academyId: ACADEMY, title: "My own course", description: "Mine", status: "published" });
    db.materials.set("own-1", { id: "own-1", courseId: COURSE, path: `${COURSE}/own.pdf`, title: "Syllabus PDF", type: "pdf", order: 5 });
    const repository = (s) => {
      const repo = deps.repository(s);
      return {
        ...repo,
        courseMaterialOrders: async (courseId) =>
          [...db.materials.values()].filter((m) => m.courseId === courseId).map((m) => ({ id: m.id, order: m.order })),
      };
    };

    const result = await publishProject(PROJECT, {}, { ...deps, repository });
    expect(result).toMatchObject({ ok: true, created: false, courseId: COURSE });
    expect(db.courses.get(COURSE)).toMatchObject({ title: "My own course", description: "Mine" });
    expect(db.materials.get("own-1")).toMatchObject({ title: "Syllabus PDF", order: 5 });
    const studio = [...db.materials.values()].filter((m) => m.id !== "own-1");
    expect(studio.length).toBeGreaterThan(0);
    expect(Math.min(...studio.map((m) => m.order))).toBe(6);
  });

  it("refuses while another publish of the project is running", async () => {
    const { db, deps } = setup();
    db.jobs.push({ id: "j", status: "running", updatedAt: new Date().toISOString() });
    expect(await publishProject(PROJECT, {}, deps)).toEqual({ ok: false, reason: "unavailable", detail: "busy" });
  });

  it("creates a new course when the linked one is gone", async () => {
    const { db, deps } = setup({ project: { courseId: "44444444-4444-4444-8444-444444444444" } });
    const result = await publishProject(PROJECT, {}, deps);
    expect(result).toMatchObject({ ok: true, created: true });
    expect(db.courses.size).toBe(1);
  });
});

describe("publishProject RAG ingestion", () => {
  it("still publishes when queueing a material for the course assistant fails", async () => {
    const { db, state, deps } = setup();
    const attempted = [];
    deps.scheduleIngestion = async (id) => {
      attempted.push(id);
      throw new Error("queue down");
    };

    const result = await publishProject(PROJECT, {}, deps);

    expect(result).toMatchObject({ ok: true, created: true });
    expect(attempted).toHaveLength(4);
    expect(db.materials.size).toBe(4);
    expect(state.project.stage).toBe("published");
  });
});

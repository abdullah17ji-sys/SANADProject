import { describe, it, expect, vi, beforeEach } from "vitest";
import { SyllabusSchema } from "@/lib/studio/schemas";

vi.mock("@/repositories/studio-repository", () => ({
  studioSession: vi.fn(),
  getStudioProject: vi.fn(),
  updateStudioProject: vi.fn(),
  syncStudioLessons: vi.fn(),
}));
vi.mock("@/lib/studio/config", () => ({ hasOpenRouter: vi.fn(() => true) }));
vi.mock("@/mastra/studio/generate-structured", () => {
  class StudioAIError extends Error {
    constructor(kind) {
      super(kind);
      this.kind = kind;
    }
  }
  return { StudioAIError, generateStructured: vi.fn() };
});

const repo = await import("@/repositories/studio-repository");
const config = await import("@/lib/studio/config");
const { generateStructured, StudioAIError } = await import("@/mastra/studio/generate-structured");
const { generateSyllabus, regenerateSyllabusModule, saveSyllabus } = await import("@/lib/studio/syllabus/service");
const { needsRefinement, phaseTimeout } = await import("@/mastra/studio/syllabus/workflow");

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";

const brief = {
  title: "Python for analysts",
  subtitle: "",
  description: "Automate data work with Python.",
  audience: "Business analysts",
  level: "beginner",
  prerequisites: [],
  outcomes: ["Write Python scripts", "Clean tabular data with pandas"],
  titleOptions: [],
  estimatedHours: 1,
  category: "",
  tags: [],
  tone: "",
};

const project = (patch = {}) => ({
  id: PROJECT_ID,
  title: "",
  idea: "Python for analysts",
  language: "en",
  audience: "",
  level: "beginner",
  brief,
  syllabus: null,
  stage: "brief",
  ...patch,
});

const draftReply = {
  modules: [
    {
      id: "Module 1",
      title: "Python basics",
      summary: "Start here.",
      lessons: [
        { id: "M1 L1", title: "Welcome", durationMinutes: 8, kind: "lecture", objectives: ["Describe the course"] },
        { id: "m1-l1", title: "Variables", durationMinutes: "12", kind: "Demo", objectives: ["Use variables"] },
      ],
    },
    { title: "Data", lessons: [{ title: "pandas intro", durationMinutes: 20, kind: "practice" }] },
  ],
  finalProject: "Clean a sales dataset.",
};

const refineReply = {
  modules: [
    ...draftReply.modules,
    { id: "m3", title: "Cleaning", lessons: [{ id: "m3-l1", title: "Cleaning data", durationMinutes: 20, kind: "practice" }] },
  ],
  finalProject: "Clean a sales dataset end to end.",
};

const critiqueReply = {
  verdict: "revise",
  coverage: [
    { outcome: "Write Python scripts", status: "covered", lessonIds: ["m1-l2"] },
    { outcome: "Clean tabular data with pandas", status: "partial", lessonIds: ["m2-l1"] },
  ],
  issues: [{ severity: "high", category: "coverage", where: "course", problem: "No cleaning lesson", fix: "Add one" }],
  strengths: [],
};

/** Simulates generateStructured: picks a reply by phase, validates it with the given schema. */
function respond(replies) {
  generateStructured.mockImplementation(async ({ instructions, schema }) => {
    const phase = instructions.includes("Rewrite ONE module")
      ? "module"
      : instructions.includes("Produce the FINAL syllabus")
        ? "refine"
        : instructions.includes("reviewer")
          ? "critique"
          : "draft";
    const reply = replies[phase];
    if (reply instanceof Error) throw reply;
    const parsed = schema.safeParse(reply);
    if (!parsed.success) throw new StudioAIError("invalid_output");
    return { data: parsed.data, model: `model-${phase}` };
  });
}

const phaseOf = (call) => {
  const i = call[0].instructions;
  if (i.includes("Produce the FINAL syllabus")) return "refine";
  if (i.includes("reviewer")) return "critique";
  if (i.includes("Rewrite ONE module")) return "module";
  return "draft";
};

const allIds = (s) => s.modules.flatMap((m) => [m.id, ...m.lessons.map((l) => l.id)]);

beforeEach(() => {
  vi.resetAllMocks();
  config.hasOpenRouter.mockReturnValue(true);
  repo.studioSession.mockResolvedValue({ user: { id: "u1" }, supabase: {} });
  repo.getStudioProject.mockResolvedValue(project());
  repo.updateStudioProject.mockImplementation(async (id, patch) => ({ ok: true, project: { ...project(), ...patch } }));
  repo.syncStudioLessons.mockImplementation(async (id, s) => ({
    ok: true,
    count: s.modules.reduce((n, m) => n + m.lessons.length, 0),
  }));
});

describe("generateSyllabus", () => {
  it("runs draft -> critique -> refine, saves and syncs lessons", async () => {
    respond({ draft: draftReply, critique: critiqueReply, refine: refineReply });
    const result = await generateSyllabus(PROJECT_ID, { feedback: "More practice please" });

    expect(result.ok).toBe(true);
    expect(generateStructured.mock.calls.map(phaseOf)).toEqual(["draft", "critique", "refine"]);
    expect(generateStructured.mock.calls.map((c) => c[0].role)).toEqual(["planner", "writer", "planner"]);
    expect(generateStructured.mock.calls[0][0].prompt).toContain("More practice please");
    expect(generateStructured.mock.calls[1][0].prompt).toContain("Computed facts");
    expect(result.phases).toEqual({ draft: "done", critique: "done", refine: "done" });
    expect(result.syllabus.modules).toHaveLength(3);
    expect(SyllabusSchema.safeParse(result.syllabus).success).toBe(true);
    const ids = allIds(result.syllabus);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["module-1", "m1-l1", "module-1-l2", "m2", "m2-l1", "m3", "m3-l1"]);

    expect(repo.updateStudioProject).toHaveBeenCalledWith(PROJECT_ID, { syllabus: result.syllabus, stage: "syllabus" });
    expect(repo.syncStudioLessons).toHaveBeenCalledWith(PROJECT_ID, result.syllabus);
  });

  it("skips the refinement when the critique approves", async () => {
    respond({ draft: draftReply, critique: { verdict: "approve", coverage: [], issues: [], strengths: ["Clear"] } });
    const result = await generateSyllabus(PROJECT_ID);
    expect(result.ok).toBe(true);
    expect(result.phases).toEqual({ draft: "done", critique: "done", refine: "skipped" });
    expect(generateStructured).toHaveBeenCalledTimes(2);
  });

  it("falls back to the draft when the critique fails", async () => {
    respond({ draft: draftReply, critique: new StudioAIError("timeout") });
    const result = await generateSyllabus(PROJECT_ID);
    expect(result.ok).toBe(true);
    expect(result.phases).toEqual({ draft: "done", critique: "failed", refine: "skipped" });
    expect(result.syllabus.modules).toHaveLength(2);
    expect(repo.syncStudioLessons).toHaveBeenCalled();
  });

  it("falls back to the draft when the refinement returns garbage", async () => {
    respond({ draft: draftReply, critique: critiqueReply, refine: { modules: [] } });
    const result = await generateSyllabus(PROJECT_ID);
    expect(result.ok).toBe(true);
    expect(result.phases.refine).toBe("failed");
    expect(result.syllabus.modules).toHaveLength(2);
  });

  it("reports a failed draft without saving", async () => {
    respond({ draft: new StudioAIError("unavailable") });
    expect(await generateSyllabus(PROJECT_ID)).toEqual({ ok: false, reason: "unavailable" });
    expect(repo.updateStudioProject).not.toHaveBeenCalled();
    expect(repo.syncStudioLessons).not.toHaveBeenCalled();
  });

  it("keeps ids (and content) of unchanged lessons when regenerating", async () => {
    const previous = {
      modules: [
        {
          id: "m1",
          title: "Old",
          summary: "",
          lessons: [
            { id: "m1-l1", title: "Old opener", summary: "", objectives: [], durationMinutes: 5, kind: "lecture" },
            { id: "m1-l2", title: "Variables", summary: "", objectives: [], durationMinutes: 5, kind: "lecture" },
          ],
        },
      ],
      finalProject: "",
    };
    repo.getStudioProject.mockResolvedValue(project({ syllabus: previous, stage: "content" }));
    respond({ draft: draftReply, critique: { verdict: "approve", coverage: [], issues: [], strengths: [] } });
    const result = await generateSyllabus(PROJECT_ID);
    const lessons = result.syllabus.modules.flatMap((m) => m.lessons);
    expect(lessons.find((l) => l.title === "Variables").id).toBe("m1-l2");
    // "Welcome" came back as "m1-l1" (the old opener's id) -> must not inherit its content.
    expect(lessons.find((l) => l.title === "Welcome").id).not.toBe("m1-l1");
    expect(generateStructured.mock.calls[0][0].prompt).toContain("m1-l2 [lecture, 5 min] Variables");
    // Stage never moves backwards.
    expect(repo.updateStudioProject.mock.calls[0][1]).not.toHaveProperty("stage");
  });

  it("requires a session, the project and a brief, and AI configuration", async () => {
    repo.studioSession.mockResolvedValueOnce(null);
    expect(await generateSyllabus(PROJECT_ID)).toEqual({ ok: false, reason: "unauthenticated" });

    repo.getStudioProject.mockResolvedValueOnce(null);
    expect(await generateSyllabus(PROJECT_ID)).toEqual({ ok: false, reason: "not_found" });

    expect(await generateSyllabus("nope")).toEqual({ ok: false, reason: "not_found" });

    repo.getStudioProject.mockResolvedValueOnce(project({ brief: null }));
    expect(await generateSyllabus(PROJECT_ID)).toMatchObject({ ok: false, reason: "invalid", detail: "brief_missing" });

    config.hasOpenRouter.mockReturnValueOnce(false);
    expect(await generateSyllabus(PROJECT_ID)).toEqual({ ok: false, reason: "not_configured" });

    expect(await generateSyllabus(PROJECT_ID, { feedback: "x".repeat(2001) })).toEqual({ ok: false, reason: "invalid" });
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("maps a failed lesson sync", async () => {
    respond({ draft: draftReply, critique: { verdict: "approve", coverage: [], issues: [], strengths: [] } });
    repo.syncStudioLessons.mockResolvedValueOnce({ ok: false, reason: "forbidden" });
    expect(await generateSyllabus(PROJECT_ID)).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("regenerateSyllabusModule", () => {
  const current = {
    modules: [
      { id: "m1", title: "Basics", summary: "", lessons: [{ id: "m1-l1", title: "Intro", summary: "", objectives: [], durationMinutes: 10, kind: "lecture" }] },
      { id: "m2", title: "Data", summary: "", lessons: [{ id: "m2-l1", title: "pandas", summary: "", objectives: [], durationMinutes: 10, kind: "lecture" }] },
    ],
    finalProject: "",
  };

  it("rewrites one module, keeping its id and away from other modules' ids", async () => {
    respond({
      module: {
        id: "m7",
        title: "Data, hands-on",
        lessons: [
          { id: "m1-l1", title: "Loading CSVs", durationMinutes: 12, kind: "demo" },
          { id: "m2-l9", title: "pandas", durationMinutes: 15, kind: "practice" },
        ],
      },
    });
    const result = await regenerateSyllabusModule(PROJECT_ID, { syllabus: current, moduleId: "m2", instruction: "More practice" });
    expect(result.ok).toBe(true);
    expect(result.module.id).toBe("m2");
    expect(result.module.lessons.map((l) => l.id)).toEqual(["m2-l2", "m2-l1"]);
    const call = generateStructured.mock.calls[0][0];
    expect(call.role).toBe("planner");
    expect(call.prompt).toContain("More practice");
    expect(call.prompt).toContain('Rewrite module "m2"');
    expect(repo.updateStudioProject).not.toHaveBeenCalled();
  });

  it("validates input and maps model failures", async () => {
    expect(await regenerateSyllabusModule(PROJECT_ID, { syllabus: current, moduleId: "m9" })).toEqual({ ok: false, reason: "invalid" });
    expect(await regenerateSyllabusModule(PROJECT_ID, { syllabus: { modules: [] }, moduleId: "m1" })).toEqual({ ok: false, reason: "invalid" });
    respond({ module: new StudioAIError("timeout") });
    expect(await regenerateSyllabusModule(PROJECT_ID, { syllabus: current, moduleId: "m1" })).toEqual({ ok: false, reason: "timeout" });
  });
});

describe("saveSyllabus", () => {
  const edited = {
    modules: [
      {
        id: "m1",
        title: "Basics",
        lessons: [
          { id: "m1-l1", title: "Intro", durationMinutes: 10 },
          { id: "m1-l1", title: "Duplicate", durationMinutes: 10, kind: "practice" },
        ],
      },
    ],
  };

  it("validates, repairs duplicate ids, saves and syncs", async () => {
    const result = await saveSyllabus(PROJECT_ID, edited);
    expect(result.ok).toBe(true);
    expect(result.syllabus.modules[0].lessons.map((l) => l.id)).toEqual(["m1-l1", "m1-l2"]);
    expect(result.lessonCount).toBe(2);
    expect(repo.updateStudioProject).toHaveBeenCalledWith(PROJECT_ID, { syllabus: result.syllabus, stage: "syllabus" });
    expect(repo.syncStudioLessons).toHaveBeenCalledWith(PROJECT_ID, result.syllabus);
  });

  it("rejects invalid syllabi and projects without a brief", async () => {
    expect(await saveSyllabus(PROJECT_ID, { modules: [{ id: "m1", title: "", lessons: [] }] })).toEqual({ ok: false, reason: "invalid" });
    repo.getStudioProject.mockResolvedValueOnce(project({ brief: null }));
    expect(await saveSyllabus(PROJECT_ID, edited)).toMatchObject({ ok: false, reason: "invalid" });
    expect(repo.updateStudioProject).not.toHaveBeenCalled();
  });

  it("maps repository failures to contract reasons", async () => {
    repo.updateStudioProject.mockResolvedValueOnce({ ok: false, reason: "duplicate" });
    expect(await saveSyllabus(PROJECT_ID, edited)).toEqual({ ok: false, reason: "unknown" });
  });
});

describe("workflow helpers", () => {
  it("refines only when the critique asks for it", () => {
    expect(needsRefinement(null)).toBe(false);
    expect(needsRefinement({ verdict: "approve", coverage: [], issues: [] })).toBe(false);
    expect(needsRefinement({ verdict: "approve", coverage: [{ status: "missing" }], issues: [] })).toBe(true);
    expect(needsRefinement({ verdict: "approve", coverage: [], issues: [{ severity: "medium" }] })).toBe(true);
    expect(needsRefinement({ verdict: "revise", coverage: [], issues: [{ severity: "low" }] })).toBe(true);
  });

  it("budgets phase timeouts against the deadline", () => {
    expect(phaseTimeout(100_000, 50_000, 0)).toBe(50_000);
    expect(phaseTimeout(30_000, 50_000, 0)).toBe(22_000);
    expect(phaseTimeout(1_000, 50_000, 0)).toBe(0);
  });
});

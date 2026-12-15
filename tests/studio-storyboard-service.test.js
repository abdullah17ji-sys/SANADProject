import { beforeEach, describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => {
  class StudioAIError extends Error {
    constructor(kind, detail = kind) {
      super(detail);
      this.kind = kind;
    }
  }
  return { StudioAIError, generateStructured: vi.fn(), configured: { value: true } };
});

vi.mock("@/mastra/studio/generate-structured", () => ({
  StudioAIError: ai.StudioAIError,
  generateStructured: ai.generateStructured,
}));
vi.mock("@/lib/studio/config", () => ({
  hasOpenRouter: () => ai.configured.value,
  getStudioConfig: () => ({ ELEVENLABS_MODEL_ID: "eleven_multilingual_v2" }),
}));
vi.mock("@/repositories/studio-repository", async () => {
  const actual = await vi.importActual("@/repositories/studio-repository");
  return {
    syllabusEntry: actual.syllabusEntry,
    studioSession: vi.fn(),
    getStudioLesson: vi.fn(),
    getStudioProject: vi.fn(),
    updateStudioLesson: vi.fn(),
  };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import {
  getStudioLesson,
  getStudioProject,
  studioSession,
  updateStudioLesson,
} from "@/repositories/studio-repository";
import { generateStoryboard, saveStoryboard } from "@/lib/studio/storyboard/service";
import { CompleteStoryboardSchema } from "@/lib/studio/storyboard/model";

// --- Fixtures --------------------------------------------------------------------------------

const LESSON_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";

const content = {
  markdown: "# HTTP requests\n\nA client sends a request and the server answers.\n\nAbout 95% of websites use HTTPS.",
  keyPoints: ["Requests and responses", "Status codes"],
  examples: [],
  glossary: [],
  summary: "HTTP is a request and response protocol.",
  activity: "",
  readingMinutes: 6,
};

const project = {
  id: PROJECT_ID,
  title: "Web basics",
  idea: "Teach the web",
  language: "en",
  audience: "Beginners",
  level: "beginner",
  brief: null,
  syllabus: { modules: [{ id: "m1", title: "The web", lessons: [{ id: "m1-l1", title: "HTTP", objectives: ["Explain a request"], durationMinutes: 10 }] }] },
  settings: {},
};

const lessonRow = (patch = {}) => ({
  id: LESSON_ID,
  projectId: PROJECT_ID,
  moduleKey: "m1",
  lessonKey: "m1-l1",
  position: 0,
  title: "HTTP requests",
  content,
  contentStatus: "ready",
  storyboard: null,
  storyboardStatus: "empty",
  error: null,
  updatedAt: "2026-11-18T10:00:00.000Z",
  ...patch,
});

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

/** A messy but repairable planner reply: duplicate ids, edges by label, markdown, bad icons. */
const rawPlannerReply = {
  title: "HTTP in five minutes",
  scenes: [
    { id: "s1", type: "title", heading: "HTTP requests", body: "How the web talks", narration: "**Welcome!** 👋 Let's learn HTTP.", icon: "globe" },
    { id: "s1", type: "concept", heading: "Client and server", body: "Two roles", narration: words(40), icon: "Server" },
    {
      id: "flow",
      type: "diagram",
      heading: "Request flow",
      narration: words(50),
      diagram: {
        nodes: [{ id: "Client", label: "Client" }, { id: "srv", label: "Server" }, { label: "Database" }],
        edges: [{ from: "Client", to: "Server", label: "request" }, { from: "srv", to: "Database" }, { from: "srv", to: "ghost" }],
        layout: "sideways",
      },
    },
    { id: "code", type: "code", heading: "Fetch", narration: words(30), code: { language: "JS", source: "const res = await fetch('/api');\nconst data = await res.json();", highlight: [1, 9] } },
    { id: "stat", type: "stat", heading: "HTTPS", narration: words(20), stat: { value: "95%", suffix: "%", label: "of websites use HTTPS" } },
    { id: "cmp", type: "comparison", heading: "HTTP vs HTTPS", narration: words(35), left: { title: "HTTP", points: ["Plain text"] }, right: { title: "HTTPS", points: ["Encrypted"] } },
    { id: "steps", type: "timeline", heading: "A request", narration: words(30), steps: ["Resolve DNS", { label: "Connect", detail: "TCP and TLS" }, "Send"] },
    { id: "def", type: "quote", heading: "HTTP", narration: words(20), quote: { text: "Hypertext Transfer Protocol" } },
    { id: "sum", type: "summary", heading: "Recap", narration: words(25), bullets: ["Requests", "Responses", "Status codes"] },
    { id: "end", type: "outro", heading: "Next: status codes", body: "Try fetch yourself", narration: words(15), icon: "not-an-icon" },
  ],
};

/** The mocked agent call validates the raw reply with the schema it was given, like the real one. */
function replyWith(raw) {
  return async ({ schema }) => {
    const parsed = schema.safeParse(typeof raw === "function" ? raw() : raw);
    if (!parsed.success) throw new ai.StudioAIError("invalid_output", parsed.error.message);
    return { data: parsed.data, model: "test/model" };
  };
}

function writerReply(scenes) {
  return { scenes: scenes.map((s) => ({ id: s.id, narration: `Spoken version of ${s.id}. *Really*.` })) };
}

beforeEach(() => {
  vi.resetAllMocks();
  ai.configured.value = true;
  studioSession.mockResolvedValue({ supabase: {}, user: { id: "u1" } });
  getStudioLesson.mockResolvedValue(lessonRow());
  getStudioProject.mockResolvedValue(project);
  updateStudioLesson.mockImplementation(async (id, patch) => ({
    ok: true,
    lesson: lessonRow({ ...patch, updatedAt: "2026-11-18T10:05:00.000Z" }),
  }));
});

// --- generateStoryboard ----------------------------------------------------------------------

describe("generateStoryboard", () => {
  it("rejects a malformed id without touching the database", async () => {
    expect(await generateStoryboard("nope")).toEqual({ ok: false, reason: "invalid" });
    expect(getStudioLesson).not.toHaveBeenCalled();
  });

  it("requires a session", async () => {
    studioSession.mockResolvedValue(null);
    expect(await generateStoryboard(LESSON_ID)).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("returns not_found for a lesson or project the caller cannot see", async () => {
    getStudioLesson.mockResolvedValue(null);
    expect(await generateStoryboard(LESSON_ID)).toEqual({ ok: false, reason: "not_found" });
    getStudioLesson.mockResolvedValue(lessonRow());
    getStudioProject.mockResolvedValue(null);
    expect(await generateStoryboard(LESSON_ID)).toEqual({ ok: false, reason: "not_found" });
  });

  it("needs lesson content", async () => {
    getStudioLesson.mockResolvedValue(lessonRow({ content: null, contentStatus: "empty" }));
    expect(await generateStoryboard(LESSON_ID)).toEqual({ ok: false, reason: "invalid", missing: "content" });
    expect(updateStudioLesson).not.toHaveBeenCalled();
  });

  it("reports not_configured before marking anything", async () => {
    ai.configured.value = false;
    expect(await generateStoryboard(LESSON_ID)).toEqual({ ok: false, reason: "not_configured" });
    expect(updateStudioLesson).not.toHaveBeenCalled();
  });

  it("refuses while another generation is running", async () => {
    getStudioLesson.mockResolvedValue(lessonRow({ storyboardStatus: "generating", updatedAt: new Date().toISOString() }));
    expect(await generateStoryboard(LESSON_ID)).toMatchObject({ ok: false, reason: "invalid", busy: true });
  });

  it("plans with the planner, polishes with the writer and saves a valid storyboard", async () => {
    let planned;
    ai.generateStructured.mockImplementation(async (args) => {
      if (args.role === "planner") {
        const out = await replyWith(rawPlannerReply)(args);
        planned = out.data;
        return out;
      }
      return replyWith(writerReply(planned.scenes))(args);
    });

    const result = await generateStoryboard(LESSON_ID, { instruction: "More diagrams" });

    expect(result.ok).toBe(true);
    expect(result.polished).toBe(true);
    const [plannerCall, writerCall] = ai.generateStructured.mock.calls.map((c) => c[0]);
    expect(plannerCall.role).toBe("planner");
    expect(plannerCall.instructions).toContain("COURSE LANGUAGE: English");
    expect(plannerCall.prompt).toContain("More diagrams");
    expect(writerCall.role).toBe("writer");
    expect(writerCall.prompt).toContain('<scene id="s1"');

    expect(updateStudioLesson).toHaveBeenNthCalledWith(1, LESSON_ID, { storyboardStatus: "generating" });
    const saved = updateStudioLesson.mock.calls.at(-1)[1];
    expect(saved.storyboardStatus).toBe("ready");
    const sb = saved.storyboard;
    expect(CompleteStoryboardSchema.safeParse(sb).success).toBe(true);
    expect(new Set(sb.scenes.map((s) => s.id)).size).toBe(sb.scenes.length);
    expect(sb.scenes[0].narration).toBe("Spoken version of s1. Really.");
    expect(sb.scenes[0].icon).toBe("Globe");
    expect(sb.scenes.at(-1).icon).toBe("");
    const diagram = sb.scenes.find((s) => s.type === "diagram").diagram;
    expect(diagram.edges).toEqual([
      { from: "client", to: "srv", label: "request" },
      { from: "srv", to: "database", label: "" },
    ]);
    expect(sb.scenes.find((s) => s.type === "stat").stat.value).toBe(95);
    for (const s of sb.scenes) expect(s.durationHintSec).toBeGreaterThanOrEqual(2);
  });

  it("keeps the planner's cleaned draft when the writer fails", async () => {
    ai.generateStructured.mockImplementation(async (args) => {
      if (args.role === "planner") return replyWith(rawPlannerReply)(args);
      throw new ai.StudioAIError("timeout");
    });
    const result = await generateStoryboard(LESSON_ID);
    expect(result).toMatchObject({ ok: true, polished: false });
    const sb = updateStudioLesson.mock.calls.at(-1)[1].storyboard;
    expect(sb.scenes[0].narration).toBe("Welcome! Let's learn HTTP.");
  });

  it("falls back to the draft for scenes the writer skipped", async () => {
    ai.generateStructured.mockImplementation(async (args) => {
      if (args.role === "planner") return replyWith(rawPlannerReply)(args);
      // Missing ids fail the writer schema -> treated as a writer failure.
      return replyWith({ scenes: [{ id: "s1", narration: "Only one" }] })(args);
    });
    const result = await generateStoryboard(LESSON_ID);
    expect(result).toMatchObject({ ok: true, polished: false });
  });

  it("marks a first generation as failed and records the error", async () => {
    getStudioLesson.mockResolvedValue(lessonRow({ error: "content: earlier problem" }));
    ai.generateStructured.mockRejectedValue(new ai.StudioAIError("unavailable", "502 from provider"));
    const result = await generateStoryboard(LESSON_ID);
    expect(result).toEqual({ ok: false, reason: "unavailable" });
    expect(updateStudioLesson).toHaveBeenLastCalledWith(LESSON_ID, {
      storyboardStatus: "failed",
      error: "storyboard: unavailable: 502 from provider",
    });
  });

  it("keeps a previous storyboard usable when regeneration fails", async () => {
    getStudioLesson.mockResolvedValue(lessonRow({ storyboard: { title: "Old", scenes: [] }, storyboardStatus: "ready" }));
    ai.generateStructured.mockImplementation(replyWith({ title: "Too short", scenes: rawPlannerReply.scenes.slice(0, 3) }));
    const result = await generateStoryboard(LESSON_ID);
    expect(result).toEqual({ ok: false, reason: "invalid_output" });
    expect(updateStudioLesson.mock.calls.at(-1)[1].storyboardStatus).toBe("ready");
  });

  it("clears only its own previous error on success", async () => {
    ai.generateStructured.mockImplementation(async (args) =>
      args.role === "planner" ? replyWith(rawPlannerReply)(args) : Promise.reject(new ai.StudioAIError("timeout")),
    );
    getStudioLesson.mockResolvedValue(lessonRow({ error: "storyboard: timeout" }));
    await generateStoryboard(LESSON_ID);
    expect(updateStudioLesson.mock.calls.at(-1)[1].error).toBeNull();

    updateStudioLesson.mockClear();
    getStudioLesson.mockResolvedValue(lessonRow({ error: "quiz: invalid_output" }));
    await generateStoryboard(LESSON_ID);
    expect(updateStudioLesson.mock.calls.at(-1)[1].error).toBeUndefined();
  });
});

// --- saveStoryboard --------------------------------------------------------------------------

describe("saveStoryboard", () => {
  const edited = {
    title: "My video",
    scenes: [
      { id: "s1", type: "title", heading: "Welcome", narration: "Welcome to the lesson.", icon: "lightbulb" },
      { id: "s2", type: "bullets", heading: "Points", bullets: ["One", "Two", ""], narration: "Here are two points." },
      { id: "s3", type: "outro", heading: "Bye", narration: "See you soon." },
    ],
  };

  it("normalizes, validates and saves an edited storyboard", async () => {
    const result = await saveStoryboard(LESSON_ID, edited);
    expect(result.ok).toBe(true);
    const patch = updateStudioLesson.mock.calls[0][1];
    expect(patch.storyboardStatus).toBe("ready");
    expect(patch.storyboard.scenes[0].icon).toBe("Lightbulb");
    expect(patch.storyboard.scenes[1].bullets).toEqual(["One", "Two"]);
    expect(patch.storyboard.scenes[0].durationHintSec).toBeGreaterThanOrEqual(2);
  });

  it("returns per-scene issues instead of saving an incomplete storyboard", async () => {
    const result = await saveStoryboard(LESSON_ID, {
      ...edited,
      scenes: [edited.scenes[0], { id: "s2", type: "diagram", narration: "x" }],
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("invalid");
    expect(result.issues.some((i) => i.message === "diagram_required" && i.path[1] === 1)).toBe(true);
    expect(updateStudioLesson).not.toHaveBeenCalled();
  });

  it("rejects garbage input and checks ownership first", async () => {
    expect((await saveStoryboard(LESSON_ID, "nope")).ok).toBe(false);
    getStudioLesson.mockResolvedValue(null);
    expect(await saveStoryboard(LESSON_ID, edited)).toEqual({ ok: false, reason: "not_found" });
  });
});

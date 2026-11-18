import { beforeEach, describe, expect, it, vi } from "vitest";
import { BriefSchema } from "@/lib/studio/schemas";
import {
  advanceStage,
  brandFromAcademy,
  emptyBrief,
  fieldErrors,
  intakeFromForm,
  IntakeSchema,
  knownReason,
  moveItem,
  normalizeBrief,
  parseBrief,
  readIntake,
  withIntake,
} from "@/lib/studio/brief/logic";
import { briefInstructions, briefPrompt } from "@/lib/studio/brief/prompt";
import enBrief from "@/lib/i18n/messages/studio/en/brief.json";
import arBrief from "@/lib/i18n/messages/studio/ar/brief.json";

vi.mock("@/repositories/studio-repository", () => ({
  studioSession: vi.fn(),
  studioFailure: vi.fn(() => ({ ok: false, reason: "unknown" })),
  getStudioProject: vi.fn(),
  updateStudioProject: vi.fn(),
  createStudioProject: vi.fn(),
  deleteStudioProject: vi.fn(),
}));
vi.mock("@/repositories/academy-repository", () => ({
  getOwnAcademy: vi.fn(),
  isInstructor: vi.fn(),
}));
vi.mock("@/lib/studio/config", () => ({ hasOpenRouter: vi.fn() }));
vi.mock("@/mastra/studio/generate-structured", () => ({ generateStructured: vi.fn() }));

const repo = await import("@/repositories/studio-repository");
const academy = await import("@/repositories/academy-repository");
const config = await import("@/lib/studio/config");
const ai = await import("@/mastra/studio/generate-structured");
const { generateBrief, saveBrief } = await import("@/lib/studio/brief/service");
const { createProjectFromIdea, getProjectIntake, removeProject, updateProjectIntake } = await import(
  "@/lib/studio/brief/projects"
);

const PID = "11111111-1111-4111-8111-111111111111";
const USER = { id: "22222222-2222-4222-8222-222222222222" };

const validBrief = () => ({
  title: "Excel for Small Business",
  subtitle: "Track sales and stock with confidence",
  description: "A practical course.\n\nYou will build dashboards.",
  audience: "Small shop owners with basic computer skills",
  level: "beginner",
  prerequisites: ["Basic computer use"],
  outcomes: ["Build a sales tracker in Excel", "Create a monthly dashboard"],
  titleOptions: ["Excel Basics for Shops", "Run Your Shop with Excel", "Numbers that Grow Your Shop", "Excel for Owners"],
  estimatedHours: 4,
  category: "Business",
  tags: ["excel", "small business"],
  tone: "practical and warm",
});

const project = (patch = {}) => ({
  id: PID,
  title: "",
  idea: "Teach shop owners Excel",
  language: "en",
  audience: "",
  level: "beginner",
  brief: null,
  stage: "idea",
  settings: {},
  ...patch,
});

/** Minimal supabase stub for `select("settings")...maybeSingle()`. */
function fakeSupabase(settings = {}) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({ data: settings === null ? null : { settings }, error: null }),
  };
  return { from: vi.fn(() => chain) };
}

function signedIn(settings) {
  repo.studioSession.mockResolvedValue({ supabase: fakeSupabase(settings), user: USER });
}

beforeEach(() => {
  vi.clearAllMocks();
});

// --- logic ------------------------------------------------------------------------------------

describe("IntakeSchema / intakeFromForm", () => {
  const form = (entries) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(entries)) fd.set(k, v);
    return fd;
  };

  it("parses a submitted form, coercing the target hours", () => {
    const values = intakeFromForm(
      form({ idea: "  Learn SQL  ", language: "ar", audience: "", level: "intermediate", targetHours: "3,5" }),
    );
    const parsed = IntakeSchema.parse(values);
    expect(parsed).toEqual({ idea: "Learn SQL", language: "ar", audience: "", level: "intermediate", targetHours: 3.5 });
  });

  it("treats an empty target as not given", () => {
    const parsed = IntakeSchema.parse({ idea: "x", language: "en", audience: "", level: "beginner", targetHours: "" });
    expect(parsed.targetHours).toBeUndefined();
  });

  it.each([
    ["empty idea", { idea: "   " }, "idea", "required"],
    ["bad language", { language: "fr" }, "language", "invalid"],
    ["bad level", { level: "expert" }, "level", "invalid"],
    ["hours out of range", { targetHours: "0.2" }, "targetHours", "range"],
    ["hours not a number", { targetHours: "abc" }, "targetHours", "invalid"],
    ["idea too long", { idea: "x".repeat(4001) }, "idea", "too_long"],
  ])("rejects %s with a field error", (_name, patch, field, code) => {
    const base = { idea: "Learn SQL", language: "en", audience: "", level: "beginner", targetHours: "" };
    const res = IntakeSchema.safeParse({ ...base, ...patch });
    expect(res.success).toBe(false);
    expect(fieldErrors(res.error)[field]).toBe(code);
  });

  it("reports missing form fields instead of defaulting them", () => {
    const res = IntakeSchema.safeParse(intakeFromForm(form({ idea: "x" })));
    expect(res.success).toBe(false);
    expect(Object.keys(fieldErrors(res.error))).toEqual(expect.arrayContaining(["language", "level"]));
  });
});

describe("intake settings", () => {
  it("reads target hours from raw settings", () => {
    expect(readIntake({ intake: { targetHours: 6 } })).toEqual({ targetHours: 6 });
    expect(readIntake({ intake: { targetHours: "nope" } })).toEqual({ targetHours: null });
    expect(readIntake(null)).toEqual({ targetHours: null });
  });

  it("writes the intake without touching other settings", () => {
    const raw = { brand: { primaryColor: "#123456" }, voice: { voiceId: "v" }, intake: { targetHours: 2, other: 1 } };
    expect(withIntake(raw, { targetHours: 5 })).toEqual({
      brand: { primaryColor: "#123456" },
      voice: { voiceId: "v" },
      intake: { targetHours: 5, other: 1 },
    });
    expect(withIntake(raw, { targetHours: null }).intake).toEqual({ other: 1 });
    expect(withIntake(null, { targetHours: 1 })).toEqual({ intake: { targetHours: 1 } });
  });
});

describe("brandFromAcademy", () => {
  it("maps the academy name, colour and logo", () => {
    const brand = brandFromAcademy({ name: " Noor Academy ", primaryColor: "#ABCDEF", logoUrl: "https://x.test/logo.png" });
    expect(brand).toMatchObject({ academyName: "Noor Academy", primaryColor: "#abcdef", logoUrl: "https://x.test/logo.png" });
    expect(brand.accentColor).toBe("#e8b04b");
  });

  it("expands short hex and ignores invalid values", () => {
    expect(brandFromAcademy({ primaryColor: "#abc" }).primaryColor).toBe("#aabbcc");
    const brand = brandFromAcademy({ primaryColor: "teal", logoUrl: "javascript:alert(1)", name: "" });
    expect(brand.primaryColor).toBe("#1f5c4a");
    expect(brand.logoUrl).toBe("");
    expect(brand.academyName).toBe("");
  });

  it("returns null without an academy", () => {
    expect(brandFromAcademy(null)).toBeNull();
  });
});

describe("advanceStage", () => {
  it("moves forward but never back", () => {
    expect(advanceStage("idea", "brief")).toBe("brief");
    expect(advanceStage("brief", "brief")).toBe("brief");
    expect(advanceStage("syllabus", "brief")).toBe("syllabus");
    expect(advanceStage("published", "brief")).toBe("published");
    expect(advanceStage("archived", "brief")).toBe("archived");
    expect(advanceStage("idea", "nonsense")).toBe("idea");
  });
});

describe("normalizeBrief / parseBrief", () => {
  it("dedupes, trims and drops the title from the alternatives", () => {
    const out = normalizeBrief({
      ...validBrief(),
      title: "  Excel   for Small Business ",
      titleOptions: ["excel for small business", "A", "a", " ", "B", "C", "D", "E", "F", "G"],
      tags: ["#excel", "Excel", " data ", ""],
      outcomes: ["Build X", "build x", "Create Y"],
      estimatedHours: 3.3,
    });
    expect(out.title).toBe("Excel for Small Business");
    expect(out.titleOptions).toEqual(["A", "B", "C", "D", "E", "F"]);
    expect(out.tags).toEqual(["excel", "data"]);
    expect(out.outcomes).toEqual(["Build X", "Create Y"]);
    expect(out.estimatedHours).toBe(3.5);
  });

  it("validates with BriefSchema", () => {
    expect(parseBrief(validBrief()).success).toBe(true);
    const bad = parseBrief({ ...validBrief(), outcomes: ["Only one"] });
    expect(bad.success).toBe(false);
    expect(fieldErrors(bad.error).outcomes).toBe("required");
    const empty = parseBrief({ ...validBrief(), outcomes: ["Fine", ""] });
    expect(empty.success).toBe(false);
  });

  it("emptyBrief is a sensible editable starting point", () => {
    const b = emptyBrief({ title: "T", audience: "A", level: "advanced" });
    expect(b).toMatchObject({ title: "T", audience: "A", level: "advanced", outcomes: ["", ""] });
    expect(emptyBrief(null).level).toBe("beginner");
  });
});

describe("moveItem / knownReason", () => {
  it("reorders immutably and clamps", () => {
    const list = ["a", "b", "c"];
    expect(moveItem(list, 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveItem(list, 2, 99)).toEqual(["a", "b", "c"]);
    expect(moveItem(list, 1, -5)).toEqual(["b", "a", "c"]);
    expect(list).toEqual(["a", "b", "c"]);
  });

  it("maps unexpected reasons to unknown", () => {
    expect(knownReason("timeout")).toBe("timeout");
    expect(knownReason("duplicate")).toBe("unknown");
    expect(knownReason(undefined)).toBe("unknown");
  });
});

// --- prompt -----------------------------------------------------------------------------------

describe("brief prompt", () => {
  it("states the course language and level", () => {
    const ar = briefInstructions({ language: "ar", level: "advanced" });
    expect(ar).toContain("COURSE LANGUAGE: Arabic (ar)");
    expect(ar).toContain("ADVANCED");
    expect(ar).toMatch(/Bloom/);
    const en = briefInstructions({ language: "en", level: "beginner" });
    expect(en).toContain("COURSE LANGUAGE: English (en)");
    expect(en).toContain("BEGINNER");
  });

  it("includes the inputs, previous brief and instruction", () => {
    const text = briefPrompt(
      { idea: "Teach SQL", language: "en", level: "beginner", audience: "Analysts" },
      { targetHours: 6, instruction: "Shorter please", previousBrief: { title: "Old" } },
    );
    expect(text).toContain("<course_idea>\nTeach SQL\n</course_idea>");
    expect(text).toContain("Target audience (from the instructor): Analysts");
    expect(text).toContain("about 6 hours");
    expect(text).toContain('<previous_brief>\n{"title":"Old"}');
    expect(text).toContain("<instructor_instruction>\nShorter please");
  });

  it("asks the model to infer missing inputs", () => {
    const text = briefPrompt({ idea: "x", language: "ar", level: "beginner", audience: "" });
    expect(text).toContain("infer the most likely audience");
    expect(text).toContain("size it realistically");
    expect(text).not.toContain("<previous_brief>");
  });
});

// --- service: generateBrief -------------------------------------------------------------------

describe("generateBrief", () => {
  beforeEach(() => {
    config.hasOpenRouter.mockReturnValue(true);
    signedIn({ intake: { targetHours: 4 } });
    repo.getStudioProject.mockResolvedValue(project());
    repo.updateStudioProject.mockImplementation(async (_id, patch) => ({
      ok: true,
      project: { ...project(), ...patch },
    }));
  });

  it("rejects a malformed project id without touching the database", async () => {
    expect(await generateBrief("nope")).toEqual({ ok: false, reason: "invalid" });
    expect(repo.studioSession).not.toHaveBeenCalled();
  });

  it("returns unauthenticated without a session", async () => {
    repo.studioSession.mockResolvedValue(null);
    expect(await generateBrief(PID)).toEqual({ ok: false, reason: "unauthenticated" });
  });

  it("returns not_found for a missing / foreign project", async () => {
    repo.getStudioProject.mockResolvedValue(null);
    expect(await generateBrief(PID)).toEqual({ ok: false, reason: "not_found" });
  });

  it("returns not_configured without an OpenRouter key", async () => {
    config.hasOpenRouter.mockReturnValue(false);
    expect(await generateBrief(PID)).toEqual({ ok: false, reason: "not_configured" });
    expect(ai.generateStructured).not.toHaveBeenCalled();
  });

  it("rejects an over-long instruction", async () => {
    expect(await generateBrief(PID, { instruction: "x".repeat(1001) })).toEqual({ ok: false, reason: "invalid" });
  });

  it("generates with the planner, saves the brief, sets the empty title and the stage", async () => {
    ai.generateStructured.mockResolvedValue({
      data: { ...validBrief(), titleOptions: [...validBrief().titleOptions, "Excel for Small Business"] },
      model: "deepseek/deepseek-v4.1-flash",
    });
    const res = await generateBrief(PID);
    expect(res.ok).toBe(true);
    expect(BriefSchema.parse(res.brief)).toEqual(res.brief);
    expect(res.brief.titleOptions).not.toContain("Excel for Small Business");

    const call = ai.generateStructured.mock.calls[0][0];
    expect(call.role).toBe("planner");
    expect(call.schema).toBe(BriefSchema);
    expect(call.instructions).toContain("English (en)");
    expect(call.prompt).toContain("about 4 hours");
    expect(call.prompt).not.toContain("<previous_brief>");

    expect(repo.updateStudioProject).toHaveBeenCalledWith(PID, {
      brief: res.brief,
      title: "Excel for Small Business",
      stage: "brief",
    });
    expect(res.project.stage).toBe("brief");
  });

  it("keeps an existing title and a later stage, and revises the previous brief", async () => {
    repo.getStudioProject.mockResolvedValue(project({ title: "My title", stage: "syllabus", brief: validBrief() }));
    ai.generateStructured.mockResolvedValue({ data: validBrief(), model: "m" });
    const res = await generateBrief(PID, { instruction: "  Make it shorter " });
    expect(res.ok).toBe(true);
    const call = ai.generateStructured.mock.calls[0][0];
    expect(call.prompt).toContain("<previous_brief>");
    expect(call.prompt).toContain("Make it shorter");
    const patch = repo.updateStudioProject.mock.calls[0][1];
    expect(patch).not.toHaveProperty("title");
    expect(patch.stage).toBe("syllabus");
  });

  it("does not send the previous brief when regenerating from scratch", async () => {
    repo.getStudioProject.mockResolvedValue(project({ brief: validBrief() }));
    ai.generateStructured.mockResolvedValue({ data: validBrief(), model: "m" });
    await generateBrief(PID);
    expect(ai.generateStructured.mock.calls[0][0].prompt).not.toContain("<previous_brief>");
  });

  it.each(["timeout", "unavailable", "invalid_output", "not_configured"])(
    "maps a StudioAIError of kind %s to the reason",
    async (kind) => {
      ai.generateStructured.mockRejectedValue(Object.assign(new Error(kind), { name: "StudioAIError", kind }));
      expect(await generateBrief(PID)).toEqual({ ok: false, reason: kind });
      expect(repo.updateStudioProject).not.toHaveBeenCalled();
    },
  );

  it("maps an unexpected error to unavailable", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    ai.generateStructured.mockRejectedValue(new Error("boom"));
    expect(await generateBrief(PID)).toEqual({ ok: false, reason: "unavailable" });
    spy.mockRestore();
  });

  it("reports invalid_output when the normalised brief no longer validates", async () => {
    // Duplicate outcomes collapse to one, below the minimum of two.
    ai.generateStructured.mockResolvedValue({ data: { ...validBrief(), outcomes: ["Same", "same"] }, model: "m" });
    expect(await generateBrief(PID)).toEqual({ ok: false, reason: "invalid_output" });
  });

  it("passes a save failure through as a contract reason", async () => {
    ai.generateStructured.mockResolvedValue({ data: validBrief(), model: "m" });
    repo.updateStudioProject.mockResolvedValue({ ok: false, reason: "duplicate" });
    expect(await generateBrief(PID)).toEqual({ ok: false, reason: "unknown" });
  });
});

// --- service: saveBrief -----------------------------------------------------------------------

describe("saveBrief", () => {
  beforeEach(() => {
    signedIn({});
    repo.getStudioProject.mockResolvedValue(project({ stage: "idea" }));
    repo.updateStudioProject.mockImplementation(async (_id, patch) => ({ ok: true, project: { ...project(), ...patch } }));
  });

  it("validates before touching the database", async () => {
    const res = await saveBrief(PID, { ...validBrief(), title: "" });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("invalid");
    expect(fieldErrors(res.error).title).toBe("required");
    expect(repo.studioSession).not.toHaveBeenCalled();
  });

  it("saves the brief, uses its title and advances the stage", async () => {
    const res = await saveBrief(PID, { ...validBrief(), tags: ["#excel", "excel"] });
    expect(res.ok).toBe(true);
    expect(res.brief.tags).toEqual(["excel"]);
    expect(repo.updateStudioProject).toHaveBeenCalledWith(PID, {
      brief: res.brief,
      title: "Excel for Small Business",
      stage: "brief",
    });
  });

  it("returns not_found for a foreign project", async () => {
    repo.getStudioProject.mockResolvedValue(null);
    expect(await saveBrief(PID, validBrief())).toEqual({ ok: false, reason: "not_found" });
  });
});

// --- projects (hub + intake) ------------------------------------------------------------------

describe("createProjectFromIdea", () => {
  const input = { idea: "Teach Excel", language: "ar", audience: "Shop owners", level: "beginner", targetHours: "4" };

  beforeEach(() => {
    signedIn({});
    academy.isInstructor.mockResolvedValue(true);
    academy.getOwnAcademy.mockResolvedValue({ id: "acad-1", name: "Noor", primaryColor: "#112233", logoUrl: "" });
    repo.createStudioProject.mockImplementation(async (row) => ({ ok: true, project: { id: PID, ...row } }));
  });

  it("creates the project with the academy and its brand", async () => {
    const res = await createProjectFromIdea(input);
    expect(res.ok).toBe(true);
    const row = repo.createStudioProject.mock.calls[0][0];
    expect(row).toMatchObject({
      idea: "Teach Excel",
      language: "ar",
      audience: "Shop owners",
      level: "beginner",
      academyId: "acad-1",
    });
    expect(row.settings.brand).toMatchObject({ academyName: "Noor", primaryColor: "#112233" });
    expect(row.settings.intake).toEqual({ targetHours: 4 });
  });

  it("works without an academy row", async () => {
    academy.getOwnAcademy.mockResolvedValue(null);
    const res = await createProjectFromIdea({ ...input, targetHours: "" });
    expect(res.ok).toBe(true);
    const row = repo.createStudioProject.mock.calls[0][0];
    expect(row.academyId).toBeNull();
    expect(row.settings).toEqual({ intake: {} });
  });

  it("rejects invalid input, signed-out callers and non-instructors", async () => {
    expect((await createProjectFromIdea({ ...input, idea: "" })).reason).toBe("invalid");
    repo.studioSession.mockResolvedValueOnce(null);
    expect(await createProjectFromIdea(input)).toEqual({ ok: false, reason: "unauthenticated" });
    academy.isInstructor.mockResolvedValueOnce(false);
    expect(await createProjectFromIdea(input)).toEqual({ ok: false, reason: "forbidden" });
    expect(repo.createStudioProject).not.toHaveBeenCalled();
  });
});

describe("updateProjectIntake / getProjectIntake / removeProject", () => {
  it("updates the inputs and merges the target hours into the raw settings", async () => {
    signedIn({ voice: { voiceId: "abc" }, intake: { targetHours: 2 } });
    repo.updateStudioProject.mockResolvedValue({ ok: true, project: project() });
    const res = await updateProjectIntake(PID, {
      idea: "New idea",
      language: "en",
      audience: "",
      level: "advanced",
      targetHours: "10",
    });
    expect(res).toMatchObject({ ok: true, intake: { targetHours: 10 } });
    expect(repo.updateStudioProject).toHaveBeenCalledWith(PID, {
      idea: "New idea",
      language: "en",
      audience: "",
      level: "advanced",
      settings: { voice: { voiceId: "abc" }, intake: { targetHours: 10 } },
    });
  });

  it("returns not_found when the project is not the caller's", async () => {
    signedIn(null);
    const res = await updateProjectIntake(PID, { idea: "x", language: "en", audience: "", level: "beginner" });
    expect(res).toEqual({ ok: false, reason: "not_found" });
  });

  it("reads the stored target hours", async () => {
    signedIn({ intake: { targetHours: 7.5 } });
    expect(await getProjectIntake(PID)).toEqual({ targetHours: 7.5 });
    expect(await getProjectIntake("bad")).toEqual({ targetHours: null });
  });

  it("deletes only an existing project of the caller", async () => {
    signedIn({});
    repo.getStudioProject.mockResolvedValueOnce(null);
    expect(await removeProject(PID)).toEqual({ ok: false, reason: "not_found" });
    repo.getStudioProject.mockResolvedValueOnce(project());
    repo.deleteStudioProject.mockResolvedValueOnce({ ok: true });
    expect(await removeProject(PID)).toEqual({ ok: true });
    expect(await removeProject("x")).toEqual({ ok: false, reason: "invalid" });
  });
});

// --- i18n -------------------------------------------------------------------------------------

describe("brief messages", () => {
  const keys = (obj, prefix = "") =>
    Object.entries(obj).flatMap(([k, v]) =>
      v && typeof v === "object" && !Array.isArray(v) ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );

  it("has the same keys in English and Arabic", () => {
    expect(keys(arBrief).sort()).toEqual(keys(enBrief).sort());
  });

  it("has a message for every service reason and valid example ideas", async () => {
    const { BRIEF_REASONS } = await import("@/lib/studio/brief/logic");
    for (const reason of BRIEF_REASONS) {
      expect(enBrief.errors[reason]).toBeTruthy();
      expect(arBrief.errors[reason]).toBeTruthy();
    }
    for (const messages of [enBrief, arBrief]) {
      expect(messages.hub.examples.items).toHaveLength(4);
      for (const ex of messages.hub.examples.items) {
        expect(IntakeSchema.safeParse({ ...ex, language: "en", targetHours: ex.hours }).success).toBe(true);
      }
    }
  });
});

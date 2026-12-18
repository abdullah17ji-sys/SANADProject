import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Phase 9: the AI Studio hub (76:431 / 76:675) and the in-project Studio shell.
const nav = vi.hoisted(() => ({ pathname: "/dashboard/studio" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }),
}));
// Params are printed after the key, so "Step 3 of 5" can be asserted.
vi.mock("next-intl", () => ({
  useTranslations: (ns) => (key, params) => {
    const base = ns ? `${ns}.${key}` : key;
    if (!params) return base;
    const list = Object.entries(params)
      .map(([k, v]) => `${k}=${v}`)
      .join(",");
    return `${base}(${list})`;
  },
  useLocale: () => "en",
}));
vi.mock("@/app/dashboard/studio/actions", () => {
  const noop = async () => ({});
  return {
    deleteStudioProjectAction: noop,
    startStudioProjectAction: noop,
    createStudioProjectAction: noop,
  };
});

const { HUB_STEPS, hubStep } = await import("@/lib/studio/hub-step");
const { StudioHubView } =
  await import("@/components/studio/hub/studio-hub-view");
const { StudioShell, STUDIO_TABS } =
  await import("@/components/studio/studio-shell");
const { OVERVIEW_STAGES } = await import("@/lib/studio/pipeline/overview");
const { StepDots } = await import("@/components/studio/builder/step-dots");

const html = (el) => renderToStaticMarkup(el);
const count = (out, s) => out.split(s).length - 1;
const SMALL_TEXT = /text-\[(9|10|11|12|13)px\]/;
const ODD_RADIUS = /rounded-\[|rounded-xl\b|rounded-md\b|rounded-sm\b/;
const SEPARATORS = /[\u00b7\u2013\u2014]/;

function expectClean(out) {
  expect(out).not.toMatch(SMALL_TEXT);
  expect(out).not.toMatch(ODD_RADIUS);
  expect(out).not.toMatch(SEPARATORS);
}

afterEach(() => {
  nav.pathname = "/dashboard/studio";
});

describe("hubStep (stage and hasBrief to the 5 hub steps, section 0c)", () => {
  it("names the five steps in order", () => {
    expect(HUB_STEPS).toEqual([
      "brief",
      "syllabus",
      "lessons",
      "media",
      "publish",
    ]);
  });

  it.each([
    ["idea", false, 1, "brief"],
    ["idea", true, 2, "syllabus"],
    ["brief", false, 2, "syllabus"],
    ["brief", true, 2, "syllabus"],
    ["syllabus", true, 3, "lessons"],
    ["content", true, 3, "lessons"],
    ["media", true, 3, "lessons"],
    ["ready", true, 5, "publish"],
  ])("%s (hasBrief %s) is step %i", (stage, hasBrief, step, key) => {
    expect(hubStep({ stage, hasBrief })).toEqual({
      published: false,
      step,
      key,
    });
  });

  it("shows published projects as Published, not a step", () => {
    expect(hubStep({ stage: "published", hasBrief: true })).toEqual({
      published: true,
      step: null,
      key: null,
    });
  });

  it("falls back to the first step for a missing or unknown stage", () => {
    expect(hubStep({ stage: "nope" }).step).toBe(1);
    expect(hubStep(undefined).step).toBe(1);
    expect(hubStep({ hasBrief: true }).step).toBe(2);
  });
});

const project = (over) => ({
  id: "p1",
  title: "Classroom assessment",
  idea: "An idea",
  stage: "content",
  language: "ar",
  level: "beginner",
  updatedAt: "2026-12-10T10:00:00Z",
  hasBrief: true,
  ...over,
});

const hub = (projects) =>
  html(
    h(StudioHubView, {
      configured: true,
      courses: [],
      projects,
    }),
  );

describe("StudioHubView (76:431 / 76:675)", () => {
  it("has one display h1 over a 3px ink rule", () => {
    const out = hub([project()]);
    expect(count(out, "<h1")).toBe(1);
    expect(out).toMatch(/<h1[^>]*font-display/);
    expect(out).toContain("border-b-[3px] border-ink");
    expect(out).not.toContain("Studio.shell.title<");
    expectClean(out);
  });

  it("shows the 5-step stepper with numbers and labels, not the old pipeline", () => {
    const out = hub([]);
    const list = out.match(
      /<ol[^>]*aria-label="Studio\.brief\.hub\.pipelineLabel"[\s\S]*?<\/ol>/,
    );
    expect(list).not.toBeNull();
    expect(count(list[0], "<li")).toBe(5);
    HUB_STEPS.forEach((key, i) => {
      expect(list[0]).toContain(`Studio.builder.hub.steps.${key}`);
      expect(list[0]).toContain(`>${i + 1}<`);
    });
    expect(out).not.toContain("hub.pipeline.");
  });

  it("reads each project row as Step x of 5 plus the step name, with 5 segments", () => {
    const out = hub([project({ stage: "content" })]);
    const label =
      "Studio.builder.hub.stepOf(n=3,total=5,name=Studio.builder.hub.steps.lessons)";
    expect(out).toContain(`>${label}<`);
    const bar = out.match(/<div[^>]*role="img"[^>]*>[\s\S]*?<\/div>/)[0];
    expect(bar).toContain(`aria-label="${label}"`);
    // The visible text says it; the bar is hidden so it is not read twice.
    expect(bar).toContain('aria-hidden="true"');
    expect(count(bar, "data-state=")).toBe(5);
    expect(count(bar, 'data-state="done"')).toBe(2);
    expect(count(bar, 'data-state="current"')).toBe(1);
  });

  it("shows Published instead of a step for published projects", () => {
    const out = hub([project({ stage: "published" })]);
    expect(out).toContain(">Studio.shell.stage.published<");
    expect(out).not.toContain("Studio.builder.hub.stepOf");
    const bar = out.match(/<div[^>]*role="img"[^>]*>[\s\S]*?<\/div>/)[0];
    expect(count(bar, 'data-state="done"')).toBe(5);
  });

  it("uses SectionHead for Your projects, a 44px Continue link and a 24px+ delete button", () => {
    const out = hub([project({ level: "advanced" })]);
    expect(out).toMatch(
      /<h2[^>]*font-display[^>]*>Studio\.brief\.hub\.projects\.title</,
    );
    const cont = out.match(/<a[^>]*href="\/dashboard\/studio\/p1"[^>]*>/g);
    expect(cont.some((a) => a.includes("min-h-11"))).toBe(true);
    expect(out).toMatch(/<button[^>]*class="[^"]*btn-icon/);
    // Language, level and date are joined with " - ", never a middle dot.
    expect(out).toContain("Studio.brief.levels.advanced");
    expectClean(out);
  });

  it("shows an empty state when there are no projects", () => {
    const out = hub([]);
    expect(out).toContain("Studio.brief.hub.projects.empty");
    expect(out).toContain("border-dashed");
    expectClean(out);
  });
});

describe("StudioShell (in-project header and tabs)", () => {
  const shell = (over) =>
    html(
      h(
        StudioShell,
        {
          project: {
            id: "p1",
            title: "Classroom assessment",
            idea: "x",
            stage: "content",
            language: "ar",
            hasBrief: true,
            ...over,
          },
        },
        h("p", null, "body"),
      ),
    );

  it("keeps the in-project navigation: 10 tabs and 9 overview stages", () => {
    expect(STUDIO_TABS.map((t) => t.key)).toEqual([
      "builder",
      "overview",
      "brief",
      "syllabus",
      "lessons",
      "assessments",
      "storyboard",
      "voice",
      "video",
      "publish",
    ]);
    expect(OVERVIEW_STAGES).toHaveLength(9);
  });

  it("has one display h1, 44px tabs with one aria-current, and no nested main", () => {
    nav.pathname = "/dashboard/studio/p1/voice";
    const out = shell();
    expect(count(out, "<h1")).toBe(1);
    expect(out).toMatch(/<h1[^>]*font-display/);
    expect(out).toContain("border-b-[3px] border-ink");
    expect(out).not.toContain("<main");
    const current = out.match(/<a[^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('href="/dashboard/studio/p1/voice"');
    const tabs = out.match(/<a[^>]*href="\/dashboard\/studio\/p1[^"]*"[^>]*>/g);
    expect(tabs).toHaveLength(STUDIO_TABS.length);
    for (const tab of tabs) expect(tab).toContain("min-h-11");
    expectClean(out);
  });

  it("shows the hub step next to the title", () => {
    const out = shell();
    expect(out).toContain(
      "Studio.builder.hub.stepOf(n=3,total=5,name=Studio.builder.hub.steps.lessons)",
    );
    expect(shell({ stage: "published" })).toContain(
      ">Studio.shell.stage.published<",
    );
  });

  it("has a back link of at least 24px", () => {
    const out = shell();
    const back = out.match(/<a[^>]*href="\/dashboard\/studio"[^>]*>/)[0];
    expect(back).toMatch(/min-h-(6|11)/);
  });
});

describe("StepDots (lesson steps in the builder)", () => {
  it("gives every state its own shape, not only a colour", () => {
    const out = html(
      h(StepDots, {
        steps: {
          content: "done",
          quiz: "working",
          video: "failed",
        },
      }),
    );
    const locked = html(h(StepDots, { steps: { video: "locked" } }));
    expect(out).toMatch(/data-state="done"[^>]*>\s*<svg[^>]*lucide-check/);
    expect(out).toMatch(
      /data-state="working"[^>]*>\s*<svg[^>]*animate-spin motion-reduce:animate-none/,
    );
    expect(out).toMatch(/data-state="failed"[^>]*>\s*<svg[^>]*lucide-x/);
    expect(locked).toMatch(/data-state="locked"[^>]*>\s*<svg[^>]*lucide-lock/);
    expect(out).not.toContain("animate-pulse");
    expect(out).toContain('class="sr-only"');
    const todo = html(h(StepDots, { steps: {} }));
    expect(todo).toMatch(/data-state="todo"[^>]*border-2[^>]*><\/span>/);
  });
});

// The 12 in-project pages have no Figma frames: a consistent bold pass over every
// Studio component keeps the type scale, radii and separators in line.
function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return filesUnder(path);
    return path.endsWith(".js") ? [path] : [];
  });
}
const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// The scene thumbnail is a scaled-down picture of a video frame: its inner type
// sizes mirror the rendered slide, so they are not reading text.
const MINIATURE = /scene-thumbnail\.js$/;

describe("Studio source pass", () => {
  const files = [
    ...filesUnder(join(process.cwd(), "src/components/studio")),
    ...filesUnder(join(process.cwd(), "src/app/dashboard/studio")),
  ].filter((f) => !MINIATURE.test(f.replace(/\\/g, "/")));

  it.each(files.map((f) => [f.slice(process.cwd().length + 1), f]))(
    "%s keeps the type scale, radii and separators",
    (_, file) => {
      const src = stripComments(readFileSync(file, "utf8"));
      expect(src).not.toMatch(SMALL_TEXT);
      expect(src).not.toMatch(ODD_RADIUS);
      expect(src).not.toMatch(SEPARATORS);
    },
  );

  it("Studio messages use no middle dots or en/em dashes", () => {
    const dir = join(process.cwd(), "src/lib/i18n/messages/studio");
    const jsons = ["en", "ar"].flatMap((lang) =>
      readdirSync(join(dir, lang)).map((f) => join(dir, lang, f)),
    );
    for (const file of jsons) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(SEPARATORS);
    }
  });
});

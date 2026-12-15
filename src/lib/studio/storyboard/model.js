import { z } from "zod";
import { audioTagPattern, stripAudioTags } from "../../elevenlabs/audio-tags.js";
import { KeySchema, SCENE_TYPES, SceneSchema, StoryboardSchema } from "../schemas.js";

/**
 * Pure storyboard helpers shared by the generator (server) and the editor (browser):
 * normalization of model output, timing estimates, scene factories and the stricter
 * "every scene has the visuals its type needs" validation. No server code, no secrets.
 */

/** Errors in the shared studio_lessons.error column are prefixed so each feature shows its own. */
export const ERROR_PREFIX = "storyboard: ";

/** Spoken pace used for durationHintSec before real narration audio exists. */
export const WORDS_PER_MINUTE = { en: 150, ar: 130 };
export const MIN_SCENE_SEC = 2;
export const MAX_SCENE_SEC = 120;

/** Scene count bounds of a generated storyboard (the stored schema allows 2-40). */
export const AI_MIN_SCENES = 8;
export const AI_MAX_SCENES = 20;
export const MAX_SCENES = 40;
export const MIN_SCENES = 2;

export const MOTION_ENTER = ["fade", "slide-up", "slide-side", "scale", "typewriter", "draw"];
export const MOTION_EMPHASIS = ["none", "pulse", "highlight", "zoom"];
export const MOTION_TRANSITION = ["fade", "slide", "wipe", "none"];
export const DIAGRAM_LAYOUTS = ["horizontal", "vertical", "radial"];
export const DEFAULT_MOTION = { enter: "fade", emphasis: "none", transition: "fade" };

/**
 * Hand-picked lucide-react icons that read well as large scene decorations. The planner is
 * steered to these (it may still use any valid lucide name; the server checks it).
 */
export const SUGGESTED_ICONS = [
  "Lightbulb", "BookOpen", "GraduationCap", "Brain", "BrainCircuit", "Target", "Goal", "Rocket",
  "Database", "Server", "Cloud", "Code", "Terminal", "Cpu", "Binary", "Bot", "Network", "Workflow",
  "GitBranch", "Route", "Split", "Merge", "Layers", "Boxes", "Puzzle", "Table", "Settings", "Wrench",
  "ShieldCheck", "Lock", "KeyRound", "Users", "User", "Handshake", "MessageCircle", "Megaphone",
  "Globe", "Compass", "Map", "Milestone", "Clock", "Calendar", "TrendingUp", "ChartBar", "ChartPie",
  "ChartLine", "Calculator", "Sigma", "FlaskConical", "Atom", "Microscope", "Leaf", "HeartPulse",
  "Scale", "Gavel", "Banknote", "Wallet", "ShoppingCart", "Building", "Factory", "Briefcase",
  "PenTool", "Palette", "Camera", "Film", "Music", "Mic", "Search", "Funnel", "Eye", "CircleCheck",
  "TriangleAlert", "ListChecks", "Flag", "Star", "Award", "Trophy", "Zap", "Sparkles",
  "ArrowRightLeft", "Repeat", "RefreshCw", "Shuffle", "Link", "FileText", "Image", "Smartphone",
  "Laptop", "Wifi", "Recycle", "Sun", "Droplet", "Quote", "Hash",
];

/** Which editor fields matter for each scene type (the rest are kept but not shown). */
export const SCENE_FIELDS = {
  title: ["heading", "body"],
  bullets: ["heading", "bullets"],
  concept: ["heading", "body"],
  diagram: ["heading", "diagram"],
  code: ["heading", "code"],
  quote: ["heading", "quote"],
  stat: ["heading", "stat", "body"],
  comparison: ["heading", "comparison"],
  timeline: ["heading", "steps"],
  summary: ["heading", "bullets"],
  outro: ["heading", "body"],
};

// --- Small text utilities -------------------------------------------------------------------

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Trim + collapse inner whitespace + cut to `max` chars (on a word boundary when possible). */
export function clip(value, max) {
  const s = str(value).replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim();
}

/** Multi-line variant of clip (keeps line breaks, e.g. code). */
function clipBlock(value, max) {
  const s = str(value).replace(/\r\n?/g, "\n").replace(/^\n+|\s+$/g, "");
  return s.length <= max ? s : s.slice(0, max).replace(/\s+$/, "");
}

/** Words as a speaker would count them (Latin, Arabic, digits). */
export function countWords(text) {
  const matches = stripAudioTags(str(text)).match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’.-]*/gu);
  return matches ? matches.length : 0;
}

/** Seconds a narrator needs for `text` at the course language's pace (+1 s of breathing room). */
export function estimateSeconds(text, language = "en") {
  const words = countWords(text);
  if (!words) return MIN_SCENE_SEC;
  const wpm = WORDS_PER_MINUTE[language] ?? WORDS_PER_MINUTE.en;
  const sec = Math.ceil((words * 60) / wpm) + 1;
  return Math.min(MAX_SCENE_SEC, Math.max(MIN_SCENE_SEC, sec));
}

/** Sum of the scenes' durationHintSec. */
export function totalSeconds(scenes) {
  return (scenes ?? []).reduce((sum, s) => sum + (Number(s?.durationHintSec) || 0), 0);
}

/** 125 -> "2:05". */
export function formatDuration(totalSec) {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  const m = Math.floor(sec / 60);
  return `${m}:${String(sec % 60).padStart(2, "0")}`;
}

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;

/**
 * Plain spoken text for the voice actor: strips Markdown, URLs-in-links, code ticks, bullets,
 * emoji and decorative symbols; collapses whitespace. Keeps sentence punctuation.
 */
export function cleanNarration(value) {
  let s = str(value).replace(/\r\n?/g, "\n");
  s = s.replace(/```[\s\S]*?```/g, " "); // fenced code is never read aloud
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1"); // images
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"); // links -> their text
  // Audio tags ("[warm]") survive the bracket clean-up below; they are removed again before
  // synthesis for models that cannot read them (see voice/speakable.js).
  const tags = [];
  s = s.replace(audioTagPattern(), (tag) => `\u0001${tags.push(tag) - 1}\u0002`);
  s = s.replace(/<[^>]+>/g, " "); // stray HTML / SSML tags
  s = s.replace(/`([^`]*)`/g, "$1");
  s = s.replace(/^\s{0,3}(#{1,6}|>|[-*+•]|\d+[.)])\s+/gm, ""); // headings, quotes, list markers
  s = s.replace(/(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g, "$2"); // emphasis
  s = s.replace(EMOJI, "");
  s = s.replace(/[*#_~^|<>{}[\]\\]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/\s+([,.;:!?،؛؟])/g, "$1");
  s = s.replace(/\u0001(\d+)\u0002/g, (_, i) => tags[Number(i)] ?? "");
  return s.slice(0, 2500).trim();
}

/** Turn arbitrary text into a KeySchema-valid id ("Scene 1!" -> "scene-1"), or "". */
export function toKey(value) {
  const s = str(value)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/, "");
  return KeySchema.safeParse(s).success ? s : "";
}

/** A fresh "s<n>" id not in `taken` (a Set). */
export function nextSceneId(taken) {
  let n = taken.size + 1;
  while (taken.has(`s${n}`)) n++;
  return `s${n}`;
}

/** "light-bulb" / "lightbulb" / "Lightbulb" -> candidates in lucide's PascalCase. */
function iconCandidates(name) {
  const raw = str(name).trim();
  if (!raw) return [];
  const pascal = raw
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join("");
  const lowerTail = pascal ? pascal[0] + pascal.slice(1).toLowerCase() : "";
  return [...new Set([raw, pascal, lowerTail].filter(Boolean))];
}

/** First valid icon name for `name` according to `isIcon`, else "". */
export function resolveIcon(name, isIcon) {
  if (!isIcon) return clip(name, 40);
  for (const c of iconCandidates(name)) if (c.length <= 40 && isIcon(c)) return c;
  return "";
}

// --- Normalization (raw model / editor input -> schema-shaped scene) ------------------------

function normalizeDiagram(raw) {
  if (!isObj(raw)) return undefined;
  const nodes = [];
  const byAlias = new Map();
  const taken = new Set();
  for (const n of Array.isArray(raw.nodes) ? raw.nodes : []) {
    const label = clip(isObj(n) ? n.label ?? n.text ?? n.id : n, 80);
    if (!label) continue;
    let id = [toKey(isObj(n) ? n.id : ""), toKey(label)].find((c) => c && !taken.has(c));
    for (let k = nodes.length + 1; !id || taken.has(id); k++) id = `n${k}`;
    taken.add(id);
    nodes.push({ id, label });
    // Edges may name a node by id or by label; the first node to claim an alias keeps it.
    for (const alias of [id, isObj(n) ? n.id : null, label]) {
      const key = str(alias).trim().toLowerCase();
      if (key && !byAlias.has(key)) byAlias.set(key, id);
    }
    if (nodes.length === 8) break;
  }
  if (nodes.length < 2) return undefined;
  const lookup = (v) => byAlias.get(str(v).trim().toLowerCase());
  const seen = new Set();
  const edges = [];
  for (const e of Array.isArray(raw.edges) ? raw.edges : []) {
    if (!isObj(e)) continue;
    const from = lookup(e.from ?? e.source);
    const to = lookup(e.to ?? e.target);
    if (!from || !to || from === to || seen.has(`${from}>${to}`)) continue;
    seen.add(`${from}>${to}`);
    edges.push({ from, to, label: clip(e.label, 60) });
    if (edges.length === 12) break;
  }
  const layout = DIAGRAM_LAYOUTS.includes(raw.layout) ? raw.layout : "horizontal";
  return { nodes, edges, layout };
}

function normalizeCode(raw) {
  if (!isObj(raw)) return undefined;
  const source = clipBlock(raw.source ?? raw.code, 3000);
  if (!source.trim()) return undefined;
  const lineCount = source.split("\n").length;
  const highlight = [
    ...new Set(
      (Array.isArray(raw.highlight) ? raw.highlight : [])
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= lineCount),
    ),
  ]
    .sort((a, b) => a - b)
    .slice(0, 20);
  const language = clip(raw.language, 30).toLowerCase() || "text";
  return { language, source, highlight };
}

function parseNumber(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  const m = str(v).replace(/[,\s]/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : NaN;
}

function normalizeStat(raw) {
  if (!isObj(raw)) return undefined;
  const value = parseNumber(raw.value);
  const label = clip(raw.label, 120);
  if (!Number.isFinite(value) || !label) return undefined;
  return { value, prefix: clip(raw.prefix, 10), suffix: clip(raw.suffix, 10), label };
}

function normalizeQuote(raw) {
  if (typeof raw === "string") raw = { text: raw };
  if (!isObj(raw)) return undefined;
  const text = clip(raw.text, 400);
  return text ? { text, author: clip(raw.author, 120) } : undefined;
}

function normalizeColumn(raw) {
  if (!isObj(raw)) return undefined;
  const title = clip(raw.title, 80);
  if (!title) return undefined;
  const points = (Array.isArray(raw.points) ? raw.points : [])
    .map((p) => clip(p, 140))
    .filter(Boolean)
    .slice(0, 5);
  return { title, points };
}

function normalizeSteps(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((s) =>
      isObj(s)
        ? { label: clip(s.label ?? s.title, 80), detail: clip(s.detail ?? s.description, 200) }
        : { label: clip(s, 80), detail: "" },
    )
    .filter((s) => s.label)
    .slice(0, 8);
}

function normalizeMotion(raw) {
  const m = isObj(raw) ? raw : {};
  return {
    enter: MOTION_ENTER.includes(m.enter) ? m.enter : DEFAULT_MOTION.enter,
    emphasis: MOTION_EMPHASIS.includes(m.emphasis) ? m.emphasis : DEFAULT_MOTION.emphasis,
    transition: MOTION_TRANSITION.includes(m.transition) ? m.transition : DEFAULT_MOTION.transition,
  };
}

/**
 * Repair one scene into the SceneSchema shape. Unknown types become "concept", oversized text
 * is clipped, diagram edges that point at missing nodes are dropped, code highlights are kept
 * inside the snippet, and durationHintSec is re-estimated from the narration.
 *
 * @param {unknown} raw
 * @param {{ language?: "ar" | "en", isIcon?: (name: string) => boolean, cleanText?: boolean }} [options]
 */
export function normalizeScene(raw, { language = "en", isIcon, cleanText = true } = {}) {
  const s = isObj(raw) ? raw : {};
  const type = SCENE_TYPES.includes(s.type) ? s.type : "concept";
  const narration = cleanText ? cleanNarration(s.narration) : str(s.narration).trim().slice(0, 2500);
  const scene = {
    id: toKey(s.id),
    type,
    narration,
    heading: clip(s.heading ?? s.title, 160),
    body: clip(s.body, 600),
    bullets: (Array.isArray(s.bullets) ? s.bullets : [])
      .map((b) => clip(b, 160))
      .filter(Boolean)
      .slice(0, 6),
    steps: normalizeSteps(s.steps),
    icon: resolveIcon(s.icon, isIcon),
    durationHintSec: estimateSeconds(narration, language),
    motion: normalizeMotion(s.motion),
  };
  const optional = {
    left: normalizeColumn(s.left),
    right: normalizeColumn(s.right),
    diagram: normalizeDiagram(s.diagram),
    code: normalizeCode(s.code),
    stat: normalizeStat(s.stat),
    quote: normalizeQuote(s.quote),
  };
  for (const [key, value] of Object.entries(optional)) if (value) scene[key] = value;
  return scene;
}

/**
 * Repair a whole storyboard: normalizes scenes, guarantees unique valid ids, caps the count.
 * @param {unknown} raw
 * @param {{ language?: "ar" | "en", isIcon?: (name: string) => boolean, fallbackTitle?: string,
 *   maxScenes?: number, cleanText?: boolean }} [options]
 */
export function normalizeStoryboard(raw, options = {}) {
  const { fallbackTitle = "", maxScenes = MAX_SCENES } = options;
  const r = isObj(raw) ? raw : {};
  let scenes = (Array.isArray(r.scenes) ? r.scenes : []).map((s) => normalizeScene(s, options));
  if (scenes.length > maxScenes) {
    // Keep the closing scene: it is usually the outro.
    scenes = [...scenes.slice(0, maxScenes - 1), scenes.at(-1)];
  }
  return {
    title: clip(r.title, 200) || clip(fallbackTitle, 200),
    scenes: withUniqueIds(scenes),
  };
}

/** Keep valid, unique ids; replace missing or duplicate ones with "s<n>". */
export function withUniqueIds(scenes) {
  const taken = new Set();
  const out = scenes.map((scene) => {
    if (scene.id && !taken.has(scene.id)) {
      taken.add(scene.id);
      return scene;
    }
    return { ...scene, id: "" };
  });
  return out.map((scene) => {
    if (scene.id) return scene;
    const id = nextSceneId(taken);
    taken.add(id);
    return { ...scene, id };
  });
}

// --- Validation -----------------------------------------------------------------------------

/** Problems that make a scene unusable for its type (empty list = fine). Paths are per scene. */
export function sceneProblems(scene) {
  const problems = [];
  const need = (cond, path, code) => {
    if (!cond) problems.push({ path, code });
  };
  switch (scene.type) {
    case "title":
    case "outro":
      need(scene.heading, ["heading"], "heading_required");
      break;
    case "concept":
      need(scene.heading, ["heading"], "heading_required");
      need(scene.body, ["body"], "body_required");
      break;
    case "bullets":
      need(scene.heading, ["heading"], "heading_required");
      need(scene.bullets?.length >= 2, ["bullets"], "bullets_required");
      break;
    case "summary":
      need(
        scene.bullets?.length >= 2 || scene.steps?.length >= 2,
        ["bullets"],
        "bullets_required",
      );
      break;
    case "timeline":
      need(scene.steps?.length >= 2, ["steps"], "steps_required");
      break;
    case "diagram": {
      need(scene.diagram?.nodes?.length >= 2, ["diagram"], "diagram_required");
      const ids = new Set();
      for (const n of scene.diagram?.nodes ?? []) {
        need(!ids.has(n.id), ["diagram", "nodes"], "diagram_duplicate_node");
        ids.add(n.id);
      }
      (scene.diagram?.edges ?? []).forEach((e, i) =>
        need(ids.has(e.from) && ids.has(e.to), ["diagram", "edges", i], "diagram_bad_edge"),
      );
      break;
    }
    case "code":
      need(scene.code?.source?.trim(), ["code"], "code_required");
      break;
    case "stat":
      need(scene.stat && Number.isFinite(scene.stat.value), ["stat"], "stat_required");
      break;
    case "quote":
      need(scene.quote?.text, ["quote"], "quote_required");
      break;
    case "comparison":
      need(
        scene.left?.points?.length && scene.right?.points?.length,
        ["comparison"],
        "comparison_required",
      );
      break;
    default:
      break;
  }
  return problems;
}

function refineStoryboard(board, ctx) {
  const ids = new Set();
  board.scenes.forEach((scene, i) => {
    if (ids.has(scene.id)) {
      ctx.addIssue({ code: "custom", path: ["scenes", i, "id"], message: "duplicate_id" });
    }
    ids.add(scene.id);
    for (const p of sceneProblems(scene)) {
      ctx.addIssue({ code: "custom", path: ["scenes", i, ...p.path], message: p.code });
    }
  });
}

/** StoryboardSchema + "each scene has what its type needs" + unique ids. Used for every save. */
export const CompleteStoryboardSchema = StoryboardSchema.superRefine(refineStoryboard);

/** What the planner must return: a complete storyboard of AI_MIN..AI_MAX scenes. */
export const PlannedStoryboardSchema = StoryboardSchema.extend({
  scenes: z.array(SceneSchema).min(AI_MIN_SCENES).max(AI_MAX_SCENES),
}).superRefine(refineStoryboard);

/** What the narration writer returns: new narration per scene id. */
export const NarrationPassSchema = z.object({
  scenes: z
    .array(z.object({ id: KeySchema, narration: z.string().trim().min(1).max(2500) }))
    .min(1)
    .max(MAX_SCENES),
});

/**
 * Validate an edited storyboard for saving. Normalizes first (ids, clipping, timing) and keeps
 * the narration exactly as typed apart from trimming.
 * @returns {{ ok: true, storyboard: object } | { ok: false, issues: { path: (string|number)[], message: string }[] }}
 */
export function validateStoryboard(raw, { language = "en", isIcon } = {}) {
  const board = normalizeStoryboard(raw, { language, isIcon, cleanText: false });
  const parsed = CompleteStoryboardSchema.safeParse(board);
  if (parsed.success) return { ok: true, storyboard: parsed.data };
  return {
    ok: false,
    issues: parsed.error.issues.slice(0, 50).map((i) => ({ path: i.path, message: i.message })),
  };
}

// --- Editor helpers -------------------------------------------------------------------------

/** A new scene of `type` with placeholder-free empty fields (the editor fills them). */
export function blankScene(type, id) {
  const base = {
    id,
    type,
    narration: "",
    heading: "",
    body: "",
    bullets: [],
    steps: [],
    icon: "",
    durationHintSec: MIN_SCENE_SEC,
    motion: { ...DEFAULT_MOTION },
  };
  return withTypeDefaults(base, type);
}

/** Ensure the structured field a type needs exists (empty), so the editor can bind to it. */
export function withTypeDefaults(scene, type = scene.type) {
  const next = { ...scene, type };
  if (type === "diagram" && !next.diagram) {
    next.diagram = {
      nodes: [
        { id: "a", label: "" },
        { id: "b", label: "" },
      ],
      edges: [{ from: "a", to: "b", label: "" }],
      layout: "horizontal",
    };
  }
  if (type === "code" && !next.code) next.code = { language: "text", source: "", highlight: [] };
  if (type === "stat" && !next.stat) next.stat = { value: 0, prefix: "", suffix: "", label: "" };
  if (type === "quote" && !next.quote) next.quote = { text: "", author: "" };
  if (type === "comparison") {
    next.left ??= { title: "", points: [""] };
    next.right ??= { title: "", points: [""] };
  }
  if (type === "timeline" && !next.steps?.length) {
    next.steps = [
      { label: "", detail: "" },
      { label: "", detail: "" },
    ];
  }
  if ((type === "bullets" || type === "summary") && !next.bullets?.length) next.bullets = ["", ""];
  return next;
}

/** Copy of scene `index` inserted right after it, with a fresh id. */
export function duplicateSceneAt(scenes, index) {
  const source = scenes[index];
  if (!source) return scenes;
  const taken = new Set(scenes.map((s) => s.id));
  const copy = { ...structuredClone(source), id: nextSceneId(taken) };
  return [...scenes.slice(0, index + 1), copy, ...scenes.slice(index + 1)];
}

/** Move scene `from` to position `to` (clamped). */
export function moveScene(scenes, from, to) {
  if (from === to || from < 0 || from >= scenes.length) return scenes;
  const target = Math.max(0, Math.min(scenes.length - 1, to));
  const next = [...scenes];
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

/** Insert a blank scene of `type` after `index` (-1 = at the start). */
export function insertBlankScene(scenes, index, type) {
  const taken = new Set(scenes.map((s) => s.id));
  const scene = blankScene(type, nextSceneId(taken));
  const at = Math.max(0, Math.min(scenes.length, index + 1));
  return [...scenes.slice(0, at), scene, ...scenes.slice(at)];
}

/** Summary used by lists: scene count + estimated seconds, safe on any stored value. */
export function storyboardStats(storyboard) {
  const scenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes : [];
  return { sceneCount: scenes.length, totalSec: totalSeconds(scenes) };
}

/** A "generating" row older than this was interrupted (the request is capped at 300 s). */
export const STALE_GENERATING_MS = 6 * 60_000;

/** True while a generation is really running (not a leftover from a crashed request). */
export function isGenerating(lesson, now = Date.now()) {
  if (lesson?.storyboardStatus !== "generating") return false;
  const at = Date.parse(lesson.updatedAt ?? "");
  return !Number.isFinite(at) || now - at < STALE_GENERATING_MS;
}

const ISSUE_CODES = new Set([
  "heading_required",
  "body_required",
  "bullets_required",
  "steps_required",
  "diagram_required",
  "diagram_duplicate_node",
  "diagram_bad_edge",
  "code_required",
  "stat_required",
  "quote_required",
  "comparison_required",
  "duplicate_id",
]);

/** Translation key of a validation issue (see Studio.storyboard.issues.*). */
export function issueCode(issue) {
  if (ISSUE_CODES.has(issue?.message)) return issue.message;
  const path = issue?.path ?? [];
  if (path.length === 1 && path[0] === "scenes") return "scene_count";
  if (path[0] === "title") return "title_required";
  if (path.at(-1) === "narration") return "narration_required";
  return "generic";
}

/** Index of the scene an issue belongs to, or null for storyboard-level issues. */
export function issueScene(issue) {
  const path = issue?.path ?? [];
  return path[0] === "scenes" && Number.isInteger(path[1]) ? path[1] : null;
}

/** Parse "2, 4-6" into [2, 4, 5, 6] (1-based line numbers, max 20). */
export function parseLineList(value) {
  const out = new Set();
  for (const part of String(value ?? "").split(/[,\s،]+/)) {
    const range = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!range) continue;
    const a = Number(range[1]);
    const b = range[2] ? Number(range[2]) : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b) && out.size < 20; n++) if (n >= 1) out.add(n);
  }
  return [...out].sort((x, y) => x - y);
}

/** [2, 4, 5, 6] -> "2, 4-6". */
export function formatLineList(lines) {
  const sorted = [...new Set(lines ?? [])].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j > i ? `${sorted[i]}-${sorted[j]}` : String(sorted[i]));
    i = j;
  }
  return parts.join(", ");
}

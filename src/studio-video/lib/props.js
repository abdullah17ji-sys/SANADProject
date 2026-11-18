/**
 * Props normalization (pure). The composition must never crash on slightly-off input (older
 * storyboards, a scene missing its diagram, a bad color), so we validate with the shared schema
 * and, when that fails, repair field by field with safe defaults.
 */
import {
  BrandSchema,
  RenderSceneSchema,
  SCENE_TYPES,
  VideoPropsSchema,
} from "../../lib/studio/schemas.js";
import { isHexColor } from "./color.js";

const str = (v, max = 4000) =>
  typeof v === "string"
    ? v.slice(0, max)
    : v == null
      ? ""
      : String(v).slice(0, max);
const arr = (v) => (Array.isArray(v) ? v : []);
const int = (v, fallback) =>
  Number.isFinite(Number(v)) ? Math.round(Number(v)) : fallback;

const DEFAULT_MOTION = { enter: "fade", emphasis: "none", transition: "fade" };
const ENTERS = [
  "fade",
  "slide-up",
  "slide-side",
  "scale",
  "typewriter",
  "draw",
];
const EMPHASES = ["none", "pulse", "highlight", "zoom"];
const TRANSITIONS = ["fade", "slide", "wipe", "none"];

export function normalizeBrand(raw) {
  const parsed = BrandSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  const defaults = BrandSchema.parse({});
  const out = { ...defaults };
  for (const key of [
    "primaryColor",
    "accentColor",
    "backgroundColor",
    "textColor",
  ]) {
    if (isHexColor(raw?.[key]) && String(raw[key]).length === 7)
      out[key] = raw[key];
  }
  out.logoUrl = str(raw?.logoUrl, 2000);
  out.academyName = str(raw?.academyName, 200);
  out.fontFamily = str(raw?.fontFamily, 100);
  return out;
}

function lenientScene(raw, index, fps) {
  const motion = raw?.motion ?? {};
  const words = arr(raw?.words)
    .map((w) => ({
      text: str(w?.text, 200),
      startMs: Math.max(0, Number(w?.startMs) || 0),
      endMs: Math.max(0, Number(w?.endMs) || 0),
    }))
    .filter((w) => w.text);
  const scene = {
    id: str(raw?.id, 64) || `s${index + 1}`,
    type: SCENE_TYPES.includes(raw?.type) ? raw.type : "concept",
    narration: str(raw?.narration, 2500),
    heading: str(raw?.heading, 160),
    body: str(raw?.body, 600),
    bullets: arr(raw?.bullets)
      .map((b) => str(b, 160))
      .filter(Boolean)
      .slice(0, 6),
    steps: arr(raw?.steps)
      .map((s) => ({ label: str(s?.label, 80), detail: str(s?.detail, 200) }))
      .filter((s) => s.label)
      .slice(0, 8),
    icon: str(raw?.icon, 40),
    durationHintSec: Number(raw?.durationHintSec) || 8,
    motion: {
      enter: ENTERS.includes(motion.enter)
        ? motion.enter
        : DEFAULT_MOTION.enter,
      emphasis: EMPHASES.includes(motion.emphasis)
        ? motion.emphasis
        : DEFAULT_MOTION.emphasis,
      transition: TRANSITIONS.includes(motion.transition)
        ? motion.transition
        : DEFAULT_MOTION.transition,
    },
    audioUrl: str(raw?.audioUrl, 4000),
    durationInFrames: Math.max(
      1,
      int(
        raw?.durationInFrames,
        Math.round((Number(raw?.durationHintSec) || 8) * fps),
      ),
    ),
    words,
  };
  for (const side of ["left", "right"]) {
    const col = raw?.[side];
    if (col && typeof col === "object") {
      scene[side] = {
        title: str(col.title, 80),
        points: arr(col.points)
          .map((p) => str(p, 140))
          .filter(Boolean)
          .slice(0, 5),
      };
    }
  }
  if (raw?.diagram && Array.isArray(raw.diagram.nodes)) {
    scene.diagram = {
      nodes: raw.diagram.nodes
        .map((n) => ({ id: str(n?.id, 64), label: str(n?.label, 80) }))
        .filter((n) => n.id)
        .slice(0, 8),
      edges: arr(raw.diagram.edges)
        .map((e) => ({
          from: str(e?.from, 64),
          to: str(e?.to, 64),
          label: str(e?.label, 60),
        }))
        .slice(0, 12),
      layout: ["horizontal", "vertical", "radial"].includes(raw.diagram.layout)
        ? raw.diagram.layout
        : "horizontal",
    };
  }
  if (raw?.code && raw.code.source) {
    scene.code = {
      language: str(raw.code.language, 30) || "text",
      source: str(raw.code.source, 3000),
      highlight: arr(raw.code.highlight)
        .map((n) => int(n, 0))
        .filter((n) => n >= 1)
        .slice(0, 20),
    };
  }
  if (raw?.stat && Number.isFinite(Number(raw.stat.value))) {
    scene.stat = {
      value: Number(raw.stat.value),
      prefix: str(raw.stat.prefix, 10),
      suffix: str(raw.stat.suffix, 10),
      label: str(raw.stat.label, 120),
    };
  }
  if (raw?.quote && raw.quote.text) {
    scene.quote = {
      text: str(raw.quote.text, 400),
      author: str(raw.quote.author, 120),
    };
  }
  return scene;
}

/**
 * Always returns renderable props (never throws). Strict schema first; field-level repair second.
 */
export function normalizeVideoProps(raw) {
  const strict = VideoPropsSchema.safeParse(raw);
  if (strict.success) return strict.data;

  const fps = Math.min(60, Math.max(1, int(raw?.fps, 30)));
  const language =
    raw?.language === "en" ? "en" : raw?.language === "ar" ? "ar" : "en";
  const scenes = arr(raw?.scenes).map((s, i) => {
    const parsed = RenderSceneSchema.safeParse(s);
    return parsed.success ? parsed.data : lenientScene(s, i, fps);
  });
  return {
    title: str(raw?.title, 200),
    language,
    direction:
      raw?.direction === "rtl" || raw?.direction === "ltr"
        ? raw.direction
        : language === "ar"
          ? "rtl"
          : "ltr",
    brand: normalizeBrand(raw?.brand),
    fps,
    width: Math.max(16, int(raw?.width, 1920)),
    height: Math.max(16, int(raw?.height, 1080)),
    captions: raw?.captions !== false,
    transitionFrames: Math.min(30, Math.max(0, int(raw?.transitionFrames, 12))),
    scenes,
  };
}

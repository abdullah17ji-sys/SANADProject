/**
 * Scene-level helpers (pure): which component can actually render a scene given the data it has,
 * the list items a list-like scene shows, and number formatting.
 */

const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;

/** List items for bullets / timeline / summary scenes (steps preferred, then bullets). */
export function sceneItems(scene, { prefer = "steps" } = {}) {
  const steps = (scene?.steps ?? [])
    .filter((s) => nonEmpty(s?.label))
    .map((s) => ({
      label: s.label.trim(),
      detail: String(s.detail ?? "").trim(),
    }));
  const bullets = (scene?.bullets ?? [])
    .filter(nonEmpty)
    .map((b) => ({ label: b.trim(), detail: "" }));
  if (prefer === "bullets") return bullets.length ? bullets : steps;
  return steps.length ? steps : bullets;
}

/**
 * The scene type we will draw. A scene whose specific data is missing (e.g. a "diagram" without
 * nodes) degrades to the closest type that has what it needs, instead of rendering an empty card.
 */
export function effectiveSceneType(scene) {
  const type = scene?.type;
  const hasList = sceneItems(scene).length > 0;
  switch (type) {
    case "title":
    case "outro":
    case "concept":
      return type;
    case "bullets":
      return sceneItems(scene, { prefer: "bullets" }).length
        ? "bullets"
        : "concept";
    case "diagram":
      return (scene?.diagram?.nodes?.length ?? 0) >= 2
        ? "diagram"
        : hasList
          ? "bullets"
          : "concept";
    case "code":
      return nonEmpty(scene?.code?.source) ? "code" : "concept";
    case "quote":
      return nonEmpty(scene?.quote?.text) || nonEmpty(scene?.body)
        ? "quote"
        : "concept";
    case "stat":
      return scene?.stat && Number.isFinite(Number(scene.stat.value))
        ? "stat"
        : "concept";
    case "comparison":
      return scene?.left || scene?.right
        ? "comparison"
        : hasList
          ? "bullets"
          : "concept";
    case "timeline":
      return hasList ? "timeline" : "concept";
    case "summary":
      return hasList ? "summary" : "concept";
    default:
      return "concept";
  }
}

/** Number of decimals worth showing for a stat value (max 2). */
export function decimalsOf(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || Number.isInteger(n)) return 0;
  const s = String(Math.abs(n));
  const dot = s.indexOf(".");
  return dot < 0 ? 0 : Math.min(2, s.length - dot - 1);
}

/** Locale-aware grouping with Latin digits (deterministic across browsers and the renderer). */
export function formatNumber(value, language = "en", decimals = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return new Intl.NumberFormat(language === "ar" ? "ar" : "en-US", {
    numberingSystem: "latn",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
}

/** Two-digit ordinal used on badges: 1 -> "01". */
export function badgeNumber(i) {
  return String(i).padStart(2, "0");
}

const ARABIC_LETTERS = /[؀-ۿ]/u;

/**
 * Splits a stat into the numeric run (rendered as an LTR island: "+1.1", "53%", "$2.5") and word
 * affixes in the course script (e.g. " مليار"), which flow in the page direction around it.
 */
export function statParts({ prefix = "", suffix = "" } = {}, formatted) {
  const pre = String(prefix ?? "");
  const suf = String(suffix ?? "");
  const preWord = ARABIC_LETTERS.test(pre);
  const sufWord = ARABIC_LETTERS.test(suf);
  return {
    before: preWord ? pre.trim() : "",
    number: `${preWord ? "" : pre}${formatted}${sufWord ? "" : suf}`,
    after: sufWord ? suf.trim() : "",
  };
}

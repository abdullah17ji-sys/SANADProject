import { z } from "zod";
import { BrandSchema, BriefSchema, IdeaInputSchema, LANGUAGES, LEVELS, STAGES } from "@/lib/studio/schemas";

/**
 * Pure helpers of the "idea -> brief" feature (Studio hub + Brief tab). No server code, no
 * secrets: safe to import from client components and easy to unit test.
 */

/** Reasons a brief/hub call can fail with (the shared Studio service contract). */
export const BRIEF_REASONS = [
  "unauthenticated",
  "not_found",
  "invalid",
  "not_configured",
  "timeout",
  "unavailable",
  "invalid_output",
  "forbidden",
  "unknown",
];

/** Any reason outside the contract becomes "unknown", so the UI always has a message. */
export function knownReason(reason) {
  return BRIEF_REASONS.includes(reason) ? reason : "unknown";
}

export const INSTRUCTION_MAX = 1000;

// --- Intake (the idea form) -----------------------------------------------------------------

const optionalHours = z.preprocess((v) => {
  if (v === null || v === undefined) return undefined;
  if (typeof v === "string") {
    const s = v.trim().replace(",", ".");
    if (!s) return undefined;
    return Number(s);
  }
  return v;
}, z.number().min(0.5).max(100).optional());

/**
 * The idea form as the user submits it (strings from FormData or a plain object). Strict: every
 * field must be valid, unlike IdeaInputSchema's defaults which would silently hide a typo.
 */
export const IntakeSchema = z.object({
  idea: IdeaInputSchema.shape.idea,
  language: z.enum(LANGUAGES),
  audience: z.string().trim().max(500).default(""),
  level: z.enum(LEVELS),
  targetHours: optionalHours,
});

/** FormData -> plain object for IntakeSchema. Missing fields become "" so zod reports them. */
export function intakeFromForm(formData) {
  const get = (key) => {
    const v = formData.get(key);
    return typeof v === "string" ? v : "";
  };
  return {
    idea: get("idea"),
    language: get("language"),
    audience: get("audience"),
    level: get("level"),
    targetHours: get("targetHours"),
  };
}

/** zod issues -> { field: issueCode } for inline form errors (first issue per field wins). */
export function fieldErrors(error) {
  const out = {};
  for (const issue of error?.issues ?? []) {
    const key = issue.path.map(String).join(".") || "_";
    if (key in out) continue;
    const sized = issue.origin === "string" || issue.origin === "array";
    if (issue.code === "too_small") out[key] = sized ? "required" : "range";
    else if (issue.code === "too_big") out[key] = sized ? "too_long" : "range";
    else out[key] = "invalid";
  }
  return out;
}

/**
 * The intake extras that have no column of their own live in settings.intake (jsonb). The
 * shared ProjectSettingsSchema does not know this key yet, so read it from the RAW settings.
 */
export function readIntake(rawSettings) {
  const hours = Number(rawSettings?.intake?.targetHours);
  return { targetHours: Number.isFinite(hours) && hours >= 0.5 && hours <= 100 ? hours : null };
}

/** Raw settings with settings.intake replaced, every other key (voice, brand...) kept. */
export function withIntake(rawSettings, { targetHours }) {
  const base = rawSettings && typeof rawSettings === "object" && !Array.isArray(rawSettings) ? rawSettings : {};
  const intake = { ...(base.intake ?? {}) };
  if (targetHours == null) delete intake.targetHours;
  else intake.targetHours = targetHours;
  return { ...base, intake };
}

// --- Brand from the academy -----------------------------------------------------------------

/**
 * settings.brand for a new project from the instructor's academy (getOwnAcademy()). Only the
 * values that are valid are taken; BrandSchema fills the rest with the Studio defaults.
 */
export function brandFromAcademy(academy) {
  if (!academy) return null;
  const brand = {};
  const color = String(academy.primaryColor ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(color)) brand.primaryColor = color.toLowerCase();
  else if (/^#[0-9a-f]{3}$/i.test(color)) {
    brand.primaryColor = `#${[...color.slice(1)].map((c) => c + c).join("")}`.toLowerCase();
  }
  if (typeof academy.logoUrl === "string" && /^https?:\/\//i.test(academy.logoUrl)) {
    brand.logoUrl = academy.logoUrl.slice(0, 2000);
  }
  if (typeof academy.name === "string" && academy.name.trim()) {
    brand.academyName = academy.name.trim().slice(0, 200);
  }
  const parsed = BrandSchema.safeParse(brand);
  return parsed.success ? parsed.data : BrandSchema.parse({});
}

// --- Stage ----------------------------------------------------------------------------------

/**
 * Move a project forward to `target` without ever moving it back: regenerating the brief of a
 * project that already has a syllabus (or is published) must not reset its pipeline stage.
 * "archived" is left alone.
 */
export function advanceStage(current, target) {
  if (current === "archived") return current;
  const from = STAGES.indexOf(current);
  const to = STAGES.indexOf(target);
  if (to < 0) return current;
  return from >= to ? current : target;
}

// --- Brief cleanup --------------------------------------------------------------------------

const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const keyOf = (s) => squash(s).toLocaleLowerCase();

function uniqueStrings(list, { max, drop = [] } = {}) {
  const seen = new Set(drop.map(keyOf));
  const out = [];
  for (const item of list ?? []) {
    const value = squash(item);
    const key = keyOf(value);
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (max && out.length >= max) break;
  }
  return out;
}

/**
 * Tidy a brief (from the model or the editor) before validation: trim, drop duplicates and
 * empty rows, remove the chosen title from the alternatives, normalise tags, round hours to
 * the nearest half hour. Returns a plain object; validate it with BriefSchema afterwards.
 */
export function normalizeBrief(raw) {
  const b = raw && typeof raw === "object" ? raw : {};
  const title = squash(b.title);
  const hours = Number(b.estimatedHours);
  return {
    ...b,
    title,
    subtitle: squash(b.subtitle),
    description: String(b.description ?? "").trim().replace(/\n{3,}/g, "\n\n"),
    audience: String(b.audience ?? "").trim(),
    prerequisites: uniqueStrings(b.prerequisites, { max: 10 }),
    outcomes: uniqueStrings(b.outcomes, { max: 12 }),
    titleOptions: uniqueStrings(b.titleOptions, { max: 6, drop: [title] }),
    estimatedHours: Number.isFinite(hours) ? Math.min(100, Math.max(0.5, Math.round(hours * 2) / 2)) : b.estimatedHours,
    category: squash(b.category),
    tags: uniqueStrings(
      (b.tags ?? []).map((t) => squash(t).replace(/^#+/, "")),
      { max: 12 },
    ),
    tone: squash(b.tone),
  };
}

/** normalizeBrief + BriefSchema in one step. */
export function parseBrief(raw) {
  return BriefSchema.safeParse(normalizeBrief(raw));
}

/** A blank, editable brief for the editor when nothing has been generated yet. */
export function emptyBrief(project) {
  return {
    title: project?.title ?? "",
    subtitle: "",
    description: "",
    audience: project?.audience ?? "",
    level: LEVELS.includes(project?.level) ? project.level : "beginner",
    prerequisites: [],
    outcomes: ["", ""],
    titleOptions: [],
    estimatedHours: 2,
    category: "",
    tags: [],
    tone: "",
  };
}

/** Move item `from` to index `to` (clamped). Returns a new array. */
export function moveItem(list, from, to) {
  const next = [...list];
  if (from < 0 || from >= next.length) return next;
  const target = Math.max(0, Math.min(next.length - 1, to));
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item);
  return next;
}

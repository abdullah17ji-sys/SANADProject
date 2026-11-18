import { z } from "zod";
import { KeySchema, SyllabusSchema, STAGES } from "../schemas.js";

/**
 * Pure syllabus logic shared by the server (model output repair, saving) and the browser
 * editor (totals, moves, new items). No server imports: safe in "use client" files.
 *
 * Ids are stable short keys ("m1", "m1-l2"). studio_lessons rows are keyed by the lesson id,
 * so an id must keep pointing at the same lesson: editing keeps ids, regeneration reconciles
 * them with the previous syllabus (see normalizeSyllabus).
 */

export const LESSON_KINDS = ["lecture", "demo", "practice", "case"];

export const LIMITS = {
  modules: 20,
  lessonsPerModule: 20,
  objectives: 8,
  title: 300,
  summary: 1000,
  objective: 300,
  finalProject: 2000,
  minDuration: 1,
  maxDuration: 240,
};

const DEFAULT_DURATION = 12;

// --- Loose model output ---------------------------------------------------------------------

const looseText = z.union([z.string(), z.number()]).transform(String).optional();

/** What a model is allowed to return before repair: ids/kinds/durations may be messy. */
export const LooseLessonSchema = z.object({
  id: looseText,
  title: z.string(),
  summary: z.string().optional(),
  objectives: z.array(z.union([z.string(), z.number()]).transform(String)).optional(),
  durationMinutes: z.union([z.number(), z.string()]).optional(),
  kind: z.string().optional(),
});

export const LooseModuleSchema = z.object({
  id: looseText,
  title: z.string(),
  summary: z.string().optional(),
  lessons: z.array(LooseLessonSchema).min(1),
});

export const LooseSyllabusSchema = z.object({
  modules: z.array(LooseModuleSchema).min(1),
  finalProject: z.string().optional(),
});

// --- Small helpers --------------------------------------------------------------------------

const clean = (value, max) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Multi-line text (summaries) keeps paragraph breaks. */
const cleanBlock = (value, max) =>
  String(value ?? "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);

/** "M1 L2", "Module_1" -> "m1-l2", "module-1"; null if nothing usable is left. */
export function slugKey(value) {
  if (value == null) return null;
  const key = String(value)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/, "");
  return KeySchema.safeParse(key).success ? key : null;
}

/** A valid id is kept exactly (renaming it would orphan its lesson row); others are slugged. */
export function repairKey(value) {
  if (value != null && KeySchema.safeParse(String(value)).success) return String(value);
  return slugKey(value);
}

/** First `${prefix}${n}` (n >= start) not in `used`. */
export function nextKey(prefix, used, start = 1) {
  let n = Math.max(1, Math.floor(start));
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

const titleKey = (title) => clean(title, LIMITS.title).toLocaleLowerCase();

const KIND_ALIASES = {
  lecture: "lecture",
  lesson: "lecture",
  concept: "lecture",
  theory: "lecture",
  video: "lecture",
  "محاضرة": "lecture",
  demo: "demo",
  demonstration: "demo",
  walkthrough: "demo",
  tutorial: "demo",
  "عرض": "demo",
  "عرض عملي": "demo",
  practice: "practice",
  exercise: "practice",
  lab: "practice",
  workshop: "practice",
  project: "practice",
  activity: "practice",
  "تمرين": "practice",
  "تطبيق": "practice",
  case: "case",
  "case study": "case",
  "case-study": "case",
  "دراسة حالة": "case",
};

export function coerceKind(kind) {
  const k = String(kind ?? "").trim().toLowerCase().replace(/_/g, " ");
  return KIND_ALIASES[k] ?? "lecture";
}

export function coerceDuration(value) {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_DURATION;
  return Math.min(LIMITS.maxDuration, Math.max(LIMITS.minDuration, Math.round(n)));
}

function coerceObjectives(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const o = clean(item, LIMITS.objective);
    const k = o.toLocaleLowerCase();
    if (!o || seen.has(k)) continue;
    seen.add(k);
    out.push(o);
    if (out.length >= LIMITS.objectives) break;
  }
  return out;
}

// --- Normalization --------------------------------------------------------------------------

/** Every lesson of a syllabus as { id, title, moduleId }. */
export function flattenLessons(syllabus) {
  const out = [];
  for (const mod of syllabus?.modules ?? []) {
    for (const lesson of mod?.lessons ?? []) {
      out.push({ id: lesson.id, title: lesson.title, moduleId: mod.id });
    }
  }
  return out;
}

/**
 * Give every module and lesson a valid, unique id.
 *
 * - Without `previous` (manual edits): valid unique ids are kept as they are, even if a lesson
 *   was renamed or moved, so its generated content stays attached. Only missing, invalid or
 *   duplicate ids are replaced.
 * - With `previous` (AI regeneration): a lesson whose title matches a previous lesson takes that
 *   lesson's id (its content is kept); a lesson that reuses a previous id for a DIFFERENT title
 *   gets a fresh id, so old content never ends up attached to a new lesson.
 * - `reserved` ids are never handed out (e.g. lessons of modules not being regenerated).
 *
 * @param {{ modules: Array<{ id?: string, lessons: Array<{ id?: string, title: string }> }> }} syllabus
 * @param {{ previous?: object | null, reserved?: Iterable<string> }} [options]
 */
export function assignIds(syllabus, { previous = null, reserved = [] } = {}) {
  const used = new Set(reserved);
  const previousLessons = previous ? flattenLessons(previous) : [];
  const prevTitleById = new Map(previousLessons.map((l) => [l.id, titleKey(l.title)]));
  const prevIdByTitle = new Map();
  for (const l of previousLessons) {
    const k = titleKey(l.title);
    if (!prevIdByTitle.has(k)) prevIdByTitle.set(k, l.id);
  }
  // Fresh ids avoid every previous id, so a stale row can't be revived under a new lesson.
  // Module ids carry no content (rows are keyed by lesson id), so they only need to be unique.
  const blocked = new Set([...used, ...prevTitleById.keys()]);

  const modules = syllabus.modules.map((mod, mi) => {
    let moduleId = repairKey(mod.id);
    if (!moduleId || used.has(moduleId)) {
      moduleId = nextKey("m", used, mi + 1);
    }
    used.add(moduleId);
    blocked.add(moduleId);

    const lessons = mod.lessons.map((lesson, li) => {
      const tk = titleKey(lesson.title);
      let id = repairKey(lesson.id);
      if (previous) {
        const sameTitle = prevIdByTitle.get(tk);
        if (sameTitle && !used.has(sameTitle)) {
          id = sameTitle;
        } else if (id && prevTitleById.has(id) && prevTitleById.get(id) !== tk) {
          id = null;
        }
      }
      if (!id || used.has(id)) id = nextKey(`${moduleId}-l`, blocked, li + 1);
      used.add(id);
      blocked.add(id);
      return { ...lesson, id };
    });
    return { ...mod, id: moduleId, lessons };
  });
  return { ...syllabus, modules };
}

/**
 * Repair a loose syllabus (model output or editor draft) into the SyllabusSchema shape:
 * trims and clamps text, maps kinds, rounds durations, drops empty lessons/modules, enforces
 * the size limits and repairs ids (see assignIds). The result still has to pass
 * SyllabusSchema (e.g. it may have no modules left).
 *
 * @param {unknown} raw
 * @param {{ previous?: object | null, reserved?: Iterable<string> }} [options]
 */
export function normalizeSyllabus(raw, options = {}) {
  const modules = [];
  for (const mod of Array.isArray(raw?.modules) ? raw.modules : []) {
    const title = clean(mod?.title, LIMITS.title);
    const lessons = [];
    for (const lesson of Array.isArray(mod?.lessons) ? mod.lessons : []) {
      const lessonTitle = clean(lesson?.title, LIMITS.title);
      if (!lessonTitle) continue;
      lessons.push({
        id: lesson?.id == null ? undefined : String(lesson.id),
        title: lessonTitle,
        summary: cleanBlock(lesson?.summary, LIMITS.summary),
        objectives: coerceObjectives(lesson?.objectives),
        durationMinutes: coerceDuration(lesson?.durationMinutes),
        kind: coerceKind(lesson?.kind),
      });
      if (lessons.length >= LIMITS.lessonsPerModule) break;
    }
    if (!title || lessons.length === 0) continue;
    modules.push({
      id: mod?.id == null ? undefined : String(mod.id),
      title,
      summary: cleanBlock(mod?.summary, LIMITS.summary),
      lessons,
    });
    if (modules.length >= LIMITS.modules) break;
  }
  return assignIds(
    { modules, finalProject: cleanBlock(raw?.finalProject, LIMITS.finalProject) },
    options,
  );
}

/** Model output schema: loose input, repaired, then held to SyllabusSchema. */
export function generatedSyllabusSchema(options = {}) {
  return LooseSyllabusSchema.transform((raw) => normalizeSyllabus(raw, options)).pipe(SyllabusSchema);
}

/**
 * Model output schema for ONE module. The module keeps `moduleId`; its lessons avoid
 * `reserved` ids and reuse ids of `previous` lessons with the same title.
 */
export function generatedModuleSchema({ moduleId, previous = null, reserved = [] }) {
  return LooseModuleSchema.transform((raw) => {
    const fixed = normalizeSyllabus(
      { modules: [{ ...raw, id: moduleId }] },
      { previous, reserved },
    );
    return fixed.modules[0] ?? null;
  }).pipe(SyllabusSchema.shape.modules.element);
}

// --- Totals ---------------------------------------------------------------------------------

/** Within ±15 % of the brief's estimate counts as on target. */
export const TARGET_TOLERANCE = 0.15;

/**
 * @param {object | null} syllabus
 * @param {number | null | undefined} estimatedHours  brief.estimatedHours
 */
export function syllabusTotals(syllabus, estimatedHours) {
  const modules = syllabus?.modules ?? [];
  let lessons = 0;
  let minutes = 0;
  const kinds = { lecture: 0, demo: 0, practice: 0, case: 0 };
  for (const mod of modules) {
    for (const lesson of mod.lessons ?? []) {
      lessons++;
      const d = Number(lesson.durationMinutes);
      if (Number.isFinite(d) && d > 0) minutes += d;
      if (kinds[lesson.kind] !== undefined) kinds[lesson.kind]++;
    }
  }
  const targetMinutes =
    Number.isFinite(estimatedHours) && estimatedHours > 0 ? Math.round(estimatedHours * 60) : null;
  let status = "unknown";
  let ratio = null;
  if (targetMinutes) {
    ratio = minutes / targetMinutes;
    status =
      ratio < 1 - TARGET_TOLERANCE ? "under" : ratio > 1 + TARGET_TOLERANCE ? "over" : "on";
  }
  return { modules: modules.length, lessons, minutes, targetMinutes, ratio, status, kinds };
}

export function moduleMinutes(mod) {
  return (mod?.lessons ?? []).reduce((sum, l) => {
    const d = Number(l.durationMinutes);
    return sum + (Number.isFinite(d) && d > 0 ? d : 0);
  }, 0);
}

// --- Editor helpers -------------------------------------------------------------------------

/** Copy of `list` with the item at `index` moved by `delta` (no-op when out of range). */
export function moveItem(list, index, delta) {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(index, 1);
  next.splice(to, 0, item);
  return next;
}

export function allIds(syllabus) {
  const ids = new Set();
  for (const mod of syllabus?.modules ?? []) {
    ids.add(mod.id);
    for (const lesson of mod.lessons ?? []) ids.add(lesson.id);
  }
  return ids;
}

/**
 * Move a lesson up/down. At the edge of its module it crosses into the neighbouring module
 * (end of the previous one / start of the next one), as long as its own module keeps at
 * least one lesson.
 */
export function moveLesson(syllabus, moduleIndex, lessonIndex, delta) {
  const modules = syllabus.modules;
  const mod = modules[moduleIndex];
  if (!mod || !mod.lessons[lessonIndex]) return syllabus;
  const to = lessonIndex + delta;
  if (to >= 0 && to < mod.lessons.length) {
    const next = modules.slice();
    next[moduleIndex] = { ...mod, lessons: moveItem(mod.lessons, lessonIndex, delta) };
    return { ...syllabus, modules: next };
  }
  const targetIndex = moduleIndex + (delta < 0 ? -1 : 1);
  const target = modules[targetIndex];
  if (!target || mod.lessons.length <= 1 || target.lessons.length >= LIMITS.lessonsPerModule) {
    return syllabus;
  }
  const lesson = mod.lessons[lessonIndex];
  const next = modules.slice();
  next[moduleIndex] = { ...mod, lessons: mod.lessons.filter((_, i) => i !== lessonIndex) };
  next[targetIndex] = {
    ...target,
    lessons: delta < 0 ? [...target.lessons, lesson] : [lesson, ...target.lessons],
  };
  return { ...syllabus, modules: next };
}

/** Whether moveLesson(…, delta) would change anything. */
export function canMoveLesson(syllabus, moduleIndex, lessonIndex, delta) {
  const mod = syllabus.modules[moduleIndex];
  if (!mod) return false;
  const to = lessonIndex + delta;
  if (to >= 0 && to < mod.lessons.length) return true;
  const target = syllabus.modules[moduleIndex + (delta < 0 ? -1 : 1)];
  return Boolean(target) && mod.lessons.length > 1 && target.lessons.length < LIMITS.lessonsPerModule;
}

/** A new blank lesson for module `moduleIndex`, with an id unused anywhere in the syllabus. */
export function newLesson(syllabus, moduleIndex, { title = "", reserved = [] } = {}) {
  const mod = syllabus.modules[moduleIndex];
  const used = new Set([...allIds(syllabus), ...reserved]);
  return {
    id: nextKey(`${mod.id}-l`, used, (mod.lessons?.length ?? 0) + 1),
    title,
    summary: "",
    objectives: [],
    durationMinutes: DEFAULT_DURATION,
    kind: "lecture",
  };
}

export function newModule(syllabus, { title = "", lessonTitle = "", reserved = [] } = {}) {
  const used = new Set([...allIds(syllabus), ...reserved]);
  const id = nextKey("m", used, (syllabus?.modules?.length ?? 0) + 1);
  used.add(id);
  return {
    id,
    title,
    summary: "",
    lessons: [
      {
        id: nextKey(`${id}-l`, used, 1),
        title: lessonTitle,
        summary: "",
        objectives: [],
        durationMinutes: DEFAULT_DURATION,
        kind: "lecture",
      },
    ],
  };
}

/**
 * Editor draft -> candidate syllabus: trims text, drops blank objectives, turns duration
 * strings into numbers. Does not drop lessons or change ids (validation reports problems).
 */
export function cleanDraft(draft) {
  return {
    finalProject: String(draft?.finalProject ?? "").trim(),
    modules: (draft?.modules ?? []).map((mod) => ({
      id: mod.id,
      title: String(mod.title ?? "").trim(),
      summary: String(mod.summary ?? "").trim(),
      lessons: (mod.lessons ?? []).map((lesson) => ({
        id: lesson.id,
        title: String(lesson.title ?? "").trim(),
        summary: String(lesson.summary ?? "").trim(),
        objectives: (lesson.objectives ?? []).map((o) => String(o ?? "").trim()).filter(Boolean),
        durationMinutes:
          lesson.durationMinutes === "" || lesson.durationMinutes == null
            ? NaN
            : Number(lesson.durationMinutes),
        kind: LESSON_KINDS.includes(lesson.kind) ? lesson.kind : "lecture",
      })),
    })),
  };
}

/**
 * Validate an editor draft. Returns the parsed syllabus or the set of invalid field paths
 * ("modules.0.lessons.2.title") for highlighting.
 */
export function validateDraft(draft) {
  const parsed = SyllabusSchema.safeParse(cleanDraft(draft));
  if (parsed.success) {
    const ids = new Set();
    const dupes = new Set();
    parsed.data.modules.forEach((m, mi) => {
      if (ids.has(m.id)) dupes.add(`modules.${mi}.id`);
      ids.add(m.id);
      m.lessons.forEach((l, li) => {
        if (ids.has(l.id)) dupes.add(`modules.${mi}.lessons.${li}.id`);
        ids.add(l.id);
      });
    });
    if (dupes.size === 0) return { ok: true, syllabus: parsed.data, paths: new Set() };
    return { ok: false, paths: dupes };
  }
  return { ok: false, paths: new Set(parsed.error.issues.map((i) => i.path.join("."))) };
}

/** Lesson ids present in `before` but not in `after`. */
export function removedLessonIds(before, after) {
  const kept = new Set(flattenLessons(after).map((l) => l.id));
  return flattenLessons(before)
    .map((l) => l.id)
    .filter((id) => !kept.has(id));
}

// --- Stage ----------------------------------------------------------------------------------

/**
 * The stage to store after saving a syllabus: moves an early project forward to "syllabus",
 * never moves a project back (content/media/ready/published keep their stage) and leaves
 * archived projects alone. Returns undefined when the stage should not change.
 */
export function stageAfterSyllabus(current) {
  const order = STAGES.filter((s) => s !== "archived");
  const at = order.indexOf(current);
  const target = order.indexOf("syllabus");
  if (current === "archived") return undefined;
  return at < target ? "syllabus" : undefined;
}

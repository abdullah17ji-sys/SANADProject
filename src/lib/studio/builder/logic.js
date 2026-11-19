import { z } from "zod";
import { LANGUAGES, LEVELS, SyllabusSchema } from "../schemas.js";
import { allIds, nextKey } from "../syllabus/outline.js";

/**
 * Lesson-by-lesson course building (pure, safe in the browser).
 *
 * The Studio builds a course one lesson at a time: the syllabus is not planned up front, it
 * GROWS — each "add lesson" appends one lesson to the current section (or opens a new section).
 * The result is still a normal SyllabusSchema value, so every per-lesson feature (content,
 * quiz, storyboard, video, publish) keeps working unchanged.
 */

// --- Start a project ------------------------------------------------------------------------

const title = z.string().trim().min(1).max(200);

/** The hub's "start" form: an existing course, or a quick new one. */
export const StartSchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("existing"),
    courseId: z.string().uuid(),
    language: z.enum(LANGUAGES),
    level: z.enum(LEVELS).default("beginner"),
  }),
  z.object({
    source: z.literal("new"),
    title,
    language: z.enum(LANGUAGES),
    level: z.enum(LEVELS).default("beginner"),
  }),
]);

/** FormData -> plain object for StartSchema. */
export function startFromForm(formData) {
  const get = (key) => {
    const v = formData.get(key);
    return typeof v === "string" ? v : "";
  };
  const source = get("source") === "existing" ? "existing" : "new";
  const base = { source, language: get("language"), level: get("level") || "beginner" };
  return source === "existing" ? { ...base, courseId: get("courseId") } : { ...base, title: get("title") };
}

/** Best guess of a course's language from its text: any Arabic letter -> "ar". */
export function guessLanguage(text, fallback = "ar") {
  const s = String(text ?? "");
  if (/[؀-ۿ]/.test(s)) return "ar";
  if (/[a-z]/i.test(s)) return "en";
  return fallback;
}

// --- Add a lesson ---------------------------------------------------------------------------

export const LESSON_KINDS = ["lecture", "demo", "practice", "case"];
export const DEFAULT_LESSON_MINUTES = 10;
export const MAX_LESSONS_PER_SECTION = 20;
export const MAX_SECTIONS = 20;

/** What the instructor types (or the AI suggests) for the next lesson. */
export const NewLessonSchema = z.object({
  title: z.string().trim().min(1).max(300),
  /** What the lesson should cover, in the instructor's words. Becomes the syllabus summary. */
  notes: z.string().trim().max(1000).default(""),
  objectives: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
  kind: z.enum(LESSON_KINDS).default("lecture"),
  durationMinutes: z.coerce.number().int().min(1).max(240).default(DEFAULT_LESSON_MINUTES),
  /** Set to open a NEW section with this title; empty = add to the last section. */
  sectionTitle: z.string().trim().max(300).default(""),
});

/** What the AI returns for "suggest the next lesson". */
export const LessonSuggestionSchema = z.object({
  title: z.string().trim().min(1).max(300),
  notes: z.string().trim().max(1000).default(""),
  objectives: z.array(z.string().trim().min(1).max(300)).max(5).default([]),
  kind: z.enum(LESSON_KINDS).default("lecture"),
  durationMinutes: z.number().int().min(3).max(60).default(DEFAULT_LESSON_MINUTES),
});

/**
 * Append one lesson to a syllabus (null = the course has no lessons yet). Returns
 * { ok: true, syllabus, lessonKey, moduleKey } or { ok: false, reason: "invalid", detail }.
 * `courseTitle` names the first section when none exists yet.
 */
export function appendLesson(syllabus, input, { courseTitle = "" } = {}) {
  const parsed = NewLessonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", detail: "lesson" };
  const lesson = parsed.data;

  const current = syllabus && Array.isArray(syllabus.modules) ? syllabus : { modules: [], finalProject: "" };
  const modules = current.modules.map((m) => ({ ...m, lessons: [...m.lessons] }));
  const used = allIds(current);

  let target = modules[modules.length - 1];
  const wantsSection = Boolean(lesson.sectionTitle) || !target;
  if (wantsSection) {
    if (modules.length >= MAX_SECTIONS) return { ok: false, reason: "invalid", detail: "too_many_sections" };
    const id = nextKey("m", used, modules.length + 1);
    used.add(id);
    const sectionTitle = (lesson.sectionTitle || courseTitle || lesson.title).slice(0, 300);
    target = { id, title: sectionTitle, summary: "", lessons: [] };
    modules.push(target);
  } else if (target.lessons.length >= MAX_LESSONS_PER_SECTION) {
    return { ok: false, reason: "invalid", detail: "section_full" };
  }

  const lessonKey = nextKey(`${target.id}-l`, used, target.lessons.length + 1);
  target.lessons.push({
    id: lessonKey,
    title: lesson.title,
    summary: lesson.notes,
    objectives: lesson.objectives,
    durationMinutes: lesson.durationMinutes,
    kind: lesson.kind,
  });

  const result = SyllabusSchema.safeParse({ ...current, modules });
  if (!result.success) return { ok: false, reason: "invalid", detail: "syllabus" };
  return { ok: true, syllabus: result.data, lessonKey, moduleKey: target.id };
}

/**
 * Remove one lesson (and its section when it was the last one). Returns the new syllabus, or
 * null when no lesson is left (the project goes back to "no lessons yet").
 */
export function removeLessonFromSyllabus(syllabus, lessonKey) {
  if (!syllabus?.modules) return null;
  const modules = syllabus.modules
    .map((m) => ({ ...m, lessons: m.lessons.filter((l) => l.id !== lessonKey) }))
    .filter((m) => m.lessons.length > 0);
  return modules.length ? { ...syllabus, modules } : null;
}

/** Flat list of the syllabus lessons in order: { key, title, summary, moduleKey, moduleTitle, number }. */
export function syllabusLessons(syllabus) {
  const out = [];
  (syllabus?.modules ?? []).forEach((mod, mi) => {
    mod.lessons.forEach((lesson, li) => {
      out.push({
        key: lesson.id,
        title: lesson.title,
        summary: lesson.summary ?? "",
        moduleKey: mod.id,
        moduleTitle: mod.title,
        number: `${mi + 1}.${li + 1}`,
      });
    });
  });
  return out;
}

// --- Lesson progress ------------------------------------------------------------------------

/**
 * The steps every lesson goes through, in order. "video" covers both halves of making the
 * video: planning its scenes (the storyboard, previewed live) and rendering the file. The
 * voice-over will be added to this same step.
 */
export const LESSON_STEPS = ["content", "quiz", "video"];

/**
 * Where one lesson stands. `video` is { status: "ready" | "rendering" | "failed" | "none" }.
 * Returns { steps: { content, quiz, video }, videoPhase, scenesReady, next, done } where each
 * step is one of "done" | "working" | "failed" | "todo" | "locked", `videoPhase` says which half
 * of the video step is current ("plan" = scenes not ready yet, "render" = make the file),
 * `next` is the first step still to do (or null) and `done` counts finished steps.
 */
export function lessonProgress(lesson, video = null) {
  const asset = (status) =>
    status === "ready" ? "done" : status === "generating" ? "working" : status === "failed" ? "failed" : "todo";
  const content = asset(lesson?.contentStatus);
  const hasContent = content === "done";
  const quiz = hasContent ? asset(lesson?.quizStatus) : "locked";
  const scenes = hasContent ? asset(lesson?.storyboardStatus) : "locked";
  const scenesReady = scenes === "done";
  const videoStatus = video?.status ?? "none";
  const videoStep = !scenesReady
    ? scenes
    : videoStatus === "ready"
      ? "done"
      : videoStatus === "rendering"
        ? "working"
        : videoStatus === "failed"
          ? "failed"
          : "todo";
  const steps = { content, quiz, video: videoStep };
  const next = LESSON_STEPS.find((k) => steps[k] !== "done" && steps[k] !== "locked") ?? null;
  const done = LESSON_STEPS.filter((k) => steps[k] === "done").length;
  return { steps, videoPhase: scenesReady ? "render" : "plan", scenesReady, next, done };
}

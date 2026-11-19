import { createHash } from "node:crypto";
import { z } from "zod";
import { BriefSchema, LessonContentSchema, QuizSchema, SyllabusSchema } from "../schemas.js";
import { courseLabels } from "./labels.js";

/**
 * Pure rules of "publish a studio project as a SANAD course". No I/O: the service
 * (./service.js) feeds these with rows and writes what they return.
 *
 * WHERE THE STUDIO -> COURSE MAPPING LIVES
 * ----------------------------------------
 * Every publish writes a studio_jobs row of kind "publish". Its `result` jsonb is a
 * PublishMapping (below): for each syllabus lesson key, the ids of the course material /
 * quiz rows it produced plus a hash of the inputs. Re-publishing reads the newest mapping for
 * the same course and UPDATES those rows in place (keeping material ids, so student progress
 * that references them survives), skips unchanged files, creates what is missing and removes
 * rows of lessons that left the syllabus. A failed run still stores the partial mapping, so a
 * retry never duplicates what the failed run already created.
 * Chosen over project.settings (its schema is shared and strict) and over material display
 * fields (quizzes have nowhere to keep it, and instructors can rename titles).
 */

export const PUBLISH_JOB_KIND = "publish";
export const PUBLISH_MAPPING_VERSION = 1;

/** Limits of the SANAD course tables / instructor forms (src/lib/courses|quizzes/validation.js). */
export const COURSE_FIELD_LIMITS = { title: 120, description: 2000, category: 60 };
export const QUIZ_FIELD_LIMITS = { title: 200, question: 1000, option: 300, optionsMin: 2, optionsMax: 6 };
export const MATERIAL_TITLE_MAX = 200;

export const PublishOptionsSchema = z.object({
  academyId: z.string().uuid().optional(),
  includeVideos: z.boolean().default(true),
  includeText: z.boolean().default(true),
  includeQuizzes: z.boolean().default(true),
  includeFinalExam: z.boolean().default(true),
  /** New quizzes are published (visible to enrolled students once the course is public). */
  publishQuizzes: z.boolean().default(true),
});

const id = z.string().uuid();
const hash = z.string().max(128);

const LessonMappingSchema = z.object({
  videoMaterialId: id.optional(),
  videoHash: hash.optional(),
  textMaterialId: id.optional(),
  textHash: hash.optional(),
  quizId: id.optional(),
  quizHash: hash.optional(),
});

export const PublishMappingSchema = z.object({
  version: z.literal(PUBLISH_MAPPING_VERSION),
  courseId: id,
  lessons: z.record(z.string(), LessonMappingSchema).default({}),
  finalExam: z.object({ quizId: id.optional(), quizHash: hash.optional() }).default({}),
  publishedAt: z.string().optional(),
  summary: z.any().optional(),
});

/** The mapping stored in a publish job's result, or an empty one when unusable. */
export function readMapping(result, courseId) {
  const parsed = PublishMappingSchema.safeParse(result);
  if (!parsed.success || !courseId || parsed.data.courseId !== courseId) {
    return emptyMapping(courseId);
  }
  return parsed.data;
}

export function emptyMapping(courseId) {
  return { version: PUBLISH_MAPPING_VERSION, courseId: courseId ?? null, lessons: {}, finalExam: {} };
}

/** Stable sha256 of any JSON value (key order independent). */
export function stableHash(value) {
  const canon = (v) => {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === "object") {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, canon(v[k])]),
      );
    }
    return v;
  };
  return createHash("sha256").update(JSON.stringify(canon(value))).digest("hex");
}

/** Cuts at a word boundary and adds an ellipsis when the text is too long. */
export function clip(text, max) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Same, but keeps paragraph breaks (for descriptions). */
function clipParagraphs(text, max) {
  const s = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("。"), cut.lastIndexOf("؟ "), cut.lastIndexOf("\n"));
  return stop > max * 0.6 ? cut.slice(0, stop + 1).trimEnd() : `${cut.slice(0, cut.lastIndexOf(" ")).trimEnd()}…`;
}

export function parseBrief(raw) {
  const r = BriefSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export function parseSyllabus(raw) {
  const r = SyllabusSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export function parseContent(raw) {
  const r = LessonContentSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export function parseQuiz(raw) {
  const r = QuizSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/**
 * Course row fields (title, description, category) from the brief, within SANAD's limits.
 * The description leads with the subtitle and lists the outcomes, as an instructor would.
 */
export function courseFieldsFromBrief(project, brief) {
  const title = clip(brief?.title || project.title || project.idea, COURSE_FIELD_LIMITS.title) || "Course";
  const outcomes = (brief?.outcomes ?? []).map((o) => `• ${o}`).join("\n");
  const lead = [brief?.subtitle, brief?.description].filter(Boolean).join("\n\n");
  const full = outcomes ? `${lead}\n\n${outcomes}` : lead;
  const description =
    full.length <= COURSE_FIELD_LIMITS.description
      ? full.trim()
      : clipParagraphs(lead, COURSE_FIELD_LIMITS.description);
  const category = clip(brief?.category || brief?.tags?.[0] || "", COURSE_FIELD_LIMITS.category);
  return { title, description: description || null, category: category || null };
}

/**
 * Lessons in syllabus order with their numbering ("2.3") and module, joined to their
 * studio_lessons rows by lesson key. Rows without a syllabus entry are ignored.
 */
export function orderedLessons(syllabus, lessonRows) {
  const byKey = new Map(lessonRows.map((l) => [l.lessonKey, l]));
  const out = [];
  syllabus.modules.forEach((mod, mi) => {
    mod.lessons.forEach((entry, li) => {
      const row = byKey.get(entry.id);
      if (!row) return;
      out.push({ row, entry, module: mod, number: `${mi + 1}.${li + 1}` });
    });
  });
  return out;
}

export function materialTitle(kind, lesson, language) {
  const labels = courseLabels(language);
  const base = `${lesson.number} ${lesson.entry.title}`;
  return clip(kind === "text" ? `${base} — ${labels.notes}` : base, MATERIAL_TITLE_MAX);
}

export function quizTitle(lesson, quiz, language) {
  const labels = courseLabels(language);
  const name = quiz?.title?.trim() || lesson.entry.title;
  return clip(`${labels.quiz} ${lesson.number}: ${name}`, QUIZ_FIELD_LIMITS.title);
}

export function finalExamTitle(quiz, courseTitle, language) {
  const labels = courseLabels(language);
  const name = quiz?.title?.trim() || courseTitle;
  return clip(name.includes(labels.finalExam) ? name : `${labels.finalExam}: ${name}`, QUIZ_FIELD_LIMITS.title);
}

/** ~1.5 minutes per question, at least 5 and within the 1..600 DB range. */
export function quizDuration(questionCount) {
  return Math.min(600, Math.max(5, Math.ceil(questionCount * 1.5)));
}

/**
 * Studio questions to quiz_questions rows, exactly as the instructor quiz editor stores them:
 * type "mcq" (true/false becomes a two-option mcq: the question_type enum is mcq|short_answer),
 * options as a json array of 2..6 unique strings of <= 300 chars, correct_answer = the text of
 * the right option (students are graded by comparing that text), difficulty enum, order.
 * Questions that cannot be represented faithfully are skipped and counted.
 * @returns {{ rows: object[], skipped: number }}
 */
export function quizQuestionRows(quiz) {
  const rows = [];
  let skipped = 0;
  for (const q of quiz.questions) {
    const options = q.options.map((o) => clip(o, QUIZ_FIELD_LIMITS.option));
    const answer = options[q.answerIndex];
    const unique = new Set(options).size === options.length;
    if (
      !answer ||
      !unique ||
      options.length < QUIZ_FIELD_LIMITS.optionsMin ||
      options.length > QUIZ_FIELD_LIMITS.optionsMax ||
      !q.prompt.trim()
    ) {
      skipped++;
      continue;
    }
    rows.push({
      type: "mcq",
      difficulty: ["easy", "medium", "hard"].includes(q.difficulty) ? q.difficulty : "medium",
      question_text: clip(q.prompt, QUIZ_FIELD_LIMITS.question),
      options,
      correct_answer: answer,
      order: rows.length,
    });
  }
  return { rows, skipped };
}

/** Video media file name extension from its path / mime type. */
export function videoExtension(media) {
  const ext = /\.([a-z0-9]{2,5})$/i.exec(media?.storagePath ?? "")?.[1]?.toLowerCase();
  if (ext && ["mp4", "webm", "mov", "m4v"].includes(ext)) return ext;
  if (String(media?.mimeType ?? "").includes("webm")) return "webm";
  return "mp4";
}

/** Same rule as isPathInCourse() in src/lib/courses/validation.js. */
export function coursePath(courseId, randomId, ext) {
  return `${courseId}/${randomId}.${ext}`;
}

// --- readiness (Publish tab checklist) -----------------------------------------------------

/**
 * What is ready to publish. Lesson-level counts are over the syllabus lessons.
 * `blocking` lists what must be fixed before publishing at all.
 * @param {{ project: object, lessons: object[], videoLessonIds: Set<string> | string[],
 *   academies: object[] }} input
 */
export function computeReadiness({ project, lessons, videoLessonIds, academies }) {
  const brief = parseBrief(project.brief);
  const syllabus = parseSyllabus(project.syllabus);
  const videos = new Set(videoLessonIds ?? []);
  const ordered = syllabus ? orderedLessons(syllabus, lessons) : [];
  const total = ordered.length;
  const count = (fn) => ordered.filter(fn).length;

  const items = {
    brief: { done: Boolean(brief) },
    // A yes/no item: the checklist shows a count only for items with a numeric `total`.
    syllabus: { done: Boolean(syllabus) && total > 0, lessonCount: total },
    lessons: { done: count((l) => parseContent(l.row.content)), total },
    quizzes: { done: count((l) => parseQuiz(l.row.quiz)), total },
    videos: { done: count((l) => videos.has(l.row.id)), total },
    finalExam: { done: Boolean(parseQuiz(project.finalExam)) },
  };
  const academy = { ok: (academies ?? []).length > 0, count: (academies ?? []).length };

  const blocking = [];
  // The brief is optional: lesson-by-lesson courses take their title from the course itself.
  if (!items.syllabus.done) blocking.push("syllabus");
  if (!academy.ok) blocking.push("academy");
  if (items.syllabus.done && items.lessons.done + items.videos.done === 0) blocking.push("content");

  return { items, academy, blocking, canPublish: blocking.length === 0 };
}

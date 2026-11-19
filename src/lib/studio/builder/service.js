import { z } from "zod";
import { getOwnAcademy, isInstructor } from "@/repositories/academy-repository";
import { readMapping } from "@/lib/studio/publish/logic";
import { buildLessonDeck } from "@/lib/studio/publish/pptx";
import { LessonContentSchema, QuizSchema } from "@/lib/studio/schemas";
import {
  STUDIO_BUCKET,
  createStudioProject,
  getStudioLesson,
  getStudioProject,
  listStudioLessons,
  studioFailure,
  studioSession,
  syncStudioLessons,
  updateStudioProject,
} from "@/repositories/studio-repository";
import { hasOpenRouter } from "@/lib/studio/config";
import { brandFromAcademy } from "@/lib/studio/brief/logic";
import { generateStructured } from "@/mastra/studio/generate-structured";
import {
  LessonSuggestionSchema,
  StartSchema,
  appendLesson,
  guessLanguage,
  lessonProgress,
  removeLessonFromSyllabus,
  syllabusLessons,
} from "./logic.js";

/**
 * Lesson-by-lesson Studio (server-only): start a project from an existing course or a quick new
 * one, then grow its syllabus one lesson at a time. Everything runs under the caller's session
 * (RLS + instructor filters); every function returns { ok: true, ... } or { ok: false, reason }.
 */

if (typeof window !== "undefined") {
  throw new Error("lib/studio/builder/service.js was imported in the browser — never do this.");
}

const idSchema = z.string().uuid();
const AI_REASONS = new Set(["not_configured", "timeout", "unavailable", "invalid_output"]);

/** The caller's courses for the hub picker, newest first, with the Studio project already linked to each. */
export async function listCoursesForStudio() {
  const s = await studioSession();
  if (!s) return [];
  const [courses, projects] = await Promise.all([
    s.supabase
      .from("courses")
      .select("id, title, description, status, created_at")
      .eq("instructor_id", s.user.id)
      .order("created_at", { ascending: false }),
    s.supabase
      .from("studio_projects")
      .select("id, course_id")
      .eq("instructor_id", s.user.id)
      .neq("stage", "archived")
      .not("course_id", "is", null),
  ]);
  if (courses.error) return [];
  const projectOf = new Map((projects.data ?? []).map((p) => [p.course_id, p.id]));
  return (courses.data ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    status: c.status,
    language: guessLanguage(`${c.title} ${c.description ?? ""}`),
    projectId: projectOf.get(c.id) ?? null,
  }));
}

/**
 * Start (or reopen) the Studio project of a course.
 *  - existing: the picked course; when a project is already linked to it, that one is returned.
 *  - new: a draft course is created right away in the instructor's academy.
 * @returns {Promise<{ ok: true, projectId: string, reused: boolean } | { ok: false, reason: string, detail?: string }>}
 */
export async function startProject(input) {
  const parsed = StartSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const data = parsed.data;

  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!(await isInstructor())) return { ok: false, reason: "forbidden" };

  const academy = await getOwnAcademy().catch(() => null);
  let course;

  if (data.source === "existing") {
    const { data: row, error } = await s.supabase
      .from("courses")
      .select("id, title, description, category, academy_id")
      .eq("id", data.courseId)
      .eq("instructor_id", s.user.id)
      .maybeSingle();
    if (error) return studioFailure(error);
    if (!row) return { ok: false, reason: "not_found" };
    course = row;

    const { data: linked } = await s.supabase
      .from("studio_projects")
      .select("id")
      .eq("instructor_id", s.user.id)
      .eq("course_id", row.id)
      .neq("stage", "archived")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (linked) return { ok: true, projectId: linked.id, reused: true };
  } else {
    if (!academy) return { ok: false, reason: "forbidden", detail: "no_academy" };
    const { data: row, error } = await s.supabase
      .from("courses")
      .insert({
        academy_id: academy.id,
        instructor_id: s.user.id,
        title: data.title,
        description: null,
        category: null,
        price: 0,
        status: "draft",
      })
      .select("id, title, description, category, academy_id")
      .single();
    if (error) return studioFailure(error);
    course = row;
  }

  const brand = brandFromAcademy(academy);
  const description = (course.description ?? "").trim();
  const created = await createStudioProject({
    title: course.title.slice(0, 200),
    idea: (description || course.title).slice(0, 4000),
    language: data.language,
    level: data.level,
    academyId: course.academy_id ?? academy?.id ?? null,
    settings: { ...(brand ? { brand } : {}), origin: { kind: data.source } },
  });
  if (!created.ok) return { ok: false, reason: created.reason === "duplicate" ? "invalid" : created.reason };

  const linked = await updateStudioProject(created.project.id, { courseId: course.id, stage: "syllabus" });
  if (!linked.ok) return { ok: false, reason: linked.reason };
  return { ok: true, projectId: created.project.id, reused: false };
}

async function ownProject(projectId) {
  if (!idSchema.safeParse(projectId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const project = await getStudioProject(projectId);
  if (!project) return { ok: false, reason: "not_found" };
  return { ok: true, project };
}

async function saveSyllabus(project, syllabus) {
  const saved = await updateStudioProject(project.id, {
    syllabus,
    ...(["idea", "brief"].includes(project.stage) && { stage: "syllabus" }),
  });
  if (!saved.ok) return saved;
  // syncStudioLessons with an empty syllabus deletes every lesson row.
  const synced = await syncStudioLessons(project.id, syllabus ?? { modules: [] });
  return synced.ok ? { ok: true } : synced;
}

/**
 * Add the next lesson to the course. Returns the new studio_lessons row id so the UI can open
 * that lesson's workspace.
 * @returns {Promise<{ ok: true, lessonId: string } | { ok: false, reason: string, detail?: string }>}
 */
export async function addLesson(projectId, input) {
  const own = await ownProject(projectId);
  if (!own.ok) return own;
  const { project } = own;

  const appended = appendLesson(project.syllabus, input, { courseTitle: project.title || project.brief?.title });
  if (!appended.ok) return appended;
  const saved = await saveSyllabus(project, appended.syllabus);
  if (!saved.ok) return saved;

  const s = await studioSession();
  const { data, error } = await s.supabase
    .from("studio_lessons")
    .select("id")
    .eq("project_id", project.id)
    .eq("lesson_key", appended.lessonKey)
    .maybeSingle();
  if (error || !data) return { ok: false, reason: "unknown" };
  return { ok: true, lessonId: data.id };
}

/** Remove one lesson (its generated content, quiz, storyboard and media go with it). */
export async function removeLesson(projectId, lessonKey) {
  const own = await ownProject(projectId);
  if (!own.ok) return own;
  if (typeof lessonKey !== "string" || !lessonKey) return { ok: false, reason: "invalid" };
  const next = removeLessonFromSyllabus(own.project.syllabus, lessonKey);
  return saveSyllabus(own.project, next);
}

/**
 * Ask the planner model for the NEXT lesson only, given the course and the lessons so far.
 * Nothing is saved: the instructor reviews the suggestion in the "add lesson" form.
 * @returns {Promise<{ ok: true, suggestion: object } | { ok: false, reason: string }>}
 */
export async function suggestNextLesson(projectId, { hint = "" } = {}) {
  const own = await ownProject(projectId);
  if (!own.ok) return own;
  if (!hasOpenRouter()) return { ok: false, reason: "not_configured" };
  const { project } = own;
  const english = project.language === "en";
  const lessons = syllabusLessons(project.syllabus);
  const course = {
    title: project.brief?.title || project.title,
    description: project.brief?.description || project.idea,
    audience: project.brief?.audience || project.audience || "",
    level: project.brief?.level || project.level,
    outcomes: project.brief?.outcomes ?? [],
  };

  try {
    const { data } = await generateStructured({
      role: "planner",
      instructions:
        "You are an expert instructional designer helping an instructor build a course ONE LESSON AT A TIME. " +
        "Propose only the single next lesson: it must follow naturally from the lessons already written, " +
        "not repeat them, and be small enough for one focused video (3-20 minutes). " +
        `Write every text field in ${english ? "English" : "Modern Standard Arabic"}. ` +
        "`notes` tells the lesson writer what to cover (2-4 sentences). `kind` is one of lecture, demo, practice, case.",
      prompt: JSON.stringify(
        {
          course,
          lessonsSoFar: lessons.map((l) => ({ number: l.number, title: l.title, summary: l.summary.slice(0, 300) })),
          instructorHint: String(hint ?? "").slice(0, 500),
        },
        null,
        2,
      ),
      schema: LessonSuggestionSchema,
      timeoutMs: 90_000,
      temperature: 0.7,
      maxOutputTokens: 2_000,
    });
    return { ok: true, suggestion: LessonSuggestionSchema.parse(data) };
  } catch (error) {
    const reason = AI_REASONS.has(error?.kind) ? error.kind : error instanceof z.ZodError ? "invalid_output" : "unknown";
    if (reason === "unknown") console.error("[studio] suggest lesson failed", error?.message);
    return { ok: false, reason };
  }
}

/** Video state of each lesson: ready file > running/failed render job > none. */
async function videoStates(s, projectId) {
  const [media, jobs] = await Promise.all([
    s.supabase
      .from("studio_media")
      .select("lesson_id, status")
      .eq("project_id", projectId)
      .eq("kind", "video")
      .eq("status", "ready"),
    s.supabase
      .from("studio_jobs")
      .select("lesson_id, status, created_at")
      .eq("project_id", projectId)
      .eq("kind", "render")
      .order("created_at", { ascending: false }),
  ]);
  const out = new Map();
  for (const row of jobs.data ?? []) {
    if (!row.lesson_id || out.has(row.lesson_id)) continue;
    const status =
      row.status === "queued" || row.status === "running" ? "rendering" : row.status === "failed" ? "failed" : "none";
    out.set(row.lesson_id, { status });
  }
  for (const row of media.data ?? []) out.set(row.lesson_id, { status: "ready" });
  return out;
}

/**
 * Everything the lesson list and the lesson workspace show, as plain data. null = not found.
 * Each lesson: { id, key, number, title, summary, moduleKey, moduleTitle, steps, next, done, published }.
 */
export async function loadBuilder(projectId) {
  const own = await ownProject(projectId);
  if (!own.ok) return null;
  const { project } = own;
  const s = await studioSession();

  const [rows, videos, course, publishJob] = await Promise.all([
    listStudioLessons(project.id),
    videoStates(s, project.id),
    project.courseId
      ? s.supabase
          .from("courses")
          .select("id, title, status")
          .eq("id", project.courseId)
          .eq("instructor_id", s.user.id)
          .maybeSingle()
          .then((r) => r.data ?? null)
      : Promise.resolve(null),
    project.courseId
      ? s.supabase
          .from("studio_jobs")
          .select("result, created_at")
          .eq("project_id", project.id)
          .eq("kind", "publish")
          .eq("result->>courseId", project.courseId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
          .then((r) => r.data ?? null)
      : Promise.resolve(null),
  ]);
  const mapping = project.courseId ? readMapping(publishJob?.result, project.courseId) : null;
  const byKey = new Map(rows.map((r) => [r.lessonKey, r]));

  const lessons = syllabusLessons(project.syllabus)
    .map((entry) => {
      const row = byKey.get(entry.key);
      if (!row) return null;
      const progress = lessonProgress(row, videos.get(row.id));
      const published = mapping?.lessons?.[entry.key] ?? null;
      return {
        id: row.id,
        ...entry,
        ...progress,
        hasPublished: Boolean(published && (published.videoMaterialId || published.textMaterialId || published.quizId)),
      };
    })
    .filter(Boolean);

  return {
    project: {
      id: project.id,
      title: project.title || project.brief?.title || project.idea.slice(0, 120),
      language: project.language,
      origin: project.settings.origin?.kind ?? null,
    },
    course: course ? { id: course.id, title: course.title, status: course.status } : null,
    lessons,
  };
}

// --- Student previews -------------------------------------------------------------------------

/** Lesson + its project for the caller, with the lesson's place in the syllabus. */
async function ownLesson(lessonId) {
  if (!idSchema.safeParse(lessonId).success) return { ok: false, reason: "invalid" };
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const lesson = await getStudioLesson(lessonId);
  if (!lesson) return { ok: false, reason: "not_found" };
  const project = await getStudioProject(lesson.projectId);
  if (!project) return { ok: false, reason: "not_found" };
  const entry = syllabusLessons(project.syllabus).find((l) => l.key === lesson.lessonKey) ?? null;
  return { ok: true, s, lesson, project, entry };
}

/**
 * What a student will see for one part of a lesson. kind:
 *  - "quiz": the quiz as stored ({ quiz })
 *  - "video": a signed URL of the newest rendered video ({ url })
 * The notes deck is served as a file by the build/<lessonId>/deck route (see lessonDeck).
 */
export async function lessonPreview(lessonId, kind) {
  const own = await ownLesson(lessonId);
  if (!own.ok) return own;
  const { s, lesson } = own;
  if (kind === "quiz") {
    const quiz = QuizSchema.safeParse(lesson.quiz);
    return quiz.success ? { ok: true, quiz: quiz.data } : { ok: false, reason: "invalid" };
  }
  if (kind === "video") {
    const { data } = await s.supabase
      .from("studio_media")
      .select("storage_path")
      .eq("lesson_id", lesson.id)
      .eq("kind", "video")
      .eq("status", "ready")
      .not("storage_path", "is", null)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!data) return { ok: false, reason: "invalid" };
    const signed = await s.supabase.storage.from(STUDIO_BUCKET).createSignedUrl(data.storage_path, 60 * 60);
    if (signed.error || !signed.data?.signedUrl) return { ok: false, reason: "unknown" };
    return { ok: true, url: signed.data.signedUrl };
  }
  return { ok: false, reason: "invalid" };
}

/**
 * The lesson notes as the .pptx deck students receive when the lesson is published (same
 * builder and inputs as publishing). Returns { ok: true, buffer, fileName } or a failure.
 */
export async function lessonDeck(lessonId) {
  const own = await ownLesson(lessonId);
  if (!own.ok) return own;
  const { lesson, project, entry } = own;
  const content = LessonContentSchema.safeParse(lesson.content);
  if (!content.success) return { ok: false, reason: "invalid" };
  const { buffer } = await buildLessonDeck({
    language: project.language,
    lessonTitle: entry?.title ?? lesson.title,
    lessonNumber: entry?.number ?? String(lesson.position + 1),
    courseTitle: project.title || project.brief?.title || "",
    moduleTitle: entry?.moduleTitle ?? "",
    brand: project.settings.brand,
    content: content.data,
  });
  return { ok: true, buffer, fileName: `${(entry?.number ?? "lesson").replace(/[^\w.-]+/g, "-")}.pptx` };
}

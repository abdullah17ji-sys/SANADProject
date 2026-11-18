import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { readSettings } from "@/lib/studio/schemas";

/**
 * Core data access for AI Studio (projects + lessons). Feature-specific queries (media, jobs,
 * copilot messages, publish) live in their own studio-*-repository.js files and may import the
 * helpers exported here.
 *
 * Same rules as the other repositories: every query runs under the CALLER'S session so RLS is
 * the boundary (supabase/migrations/20261118090000_ai_studio.sql), with explicit instructor
 * filters on top. Every mutator returns { ok: true, ... } or { ok: false, reason }.
 */

export const STUDIO_BUCKET = "studio-media";

export async function studioSession() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

export function studioFailure(error) {
  if (!error) return { ok: false, reason: "unknown" };
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "23514" || error.code === "22P02") return { ok: false, reason: "invalid" };
  if (error.code === "23505") return { ok: false, reason: "duplicate" };
  return { ok: false, reason: "unknown" };
}

const PROJECT_COLUMNS =
  "id, instructor_id, academy_id, title, idea, language, audience, level, brief, syllabus, final_exam, settings, stage, course_id, published_at, created_at, updated_at";

export function mapProject(row) {
  return {
    id: row.id,
    academyId: row.academy_id,
    title: row.title,
    idea: row.idea,
    language: row.language,
    audience: row.audience,
    level: row.level,
    brief: row.brief ?? null,
    syllabus: row.syllabus ?? null,
    finalExam: row.final_exam ?? null,
    settings: readSettings(row.settings),
    stage: row.stage,
    courseId: row.course_id,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const LESSON_COLUMNS =
  "id, project_id, module_key, lesson_key, position, title, content, content_status, quiz, quiz_status, storyboard, storyboard_status, error, updated_at";

export function mapLesson(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    moduleKey: row.module_key,
    lessonKey: row.lesson_key,
    position: row.position,
    title: row.title,
    content: row.content ?? null,
    contentStatus: row.content_status,
    quiz: row.quiz ?? null,
    quizStatus: row.quiz_status,
    storyboard: row.storyboard ?? null,
    storyboardStatus: row.storyboard_status,
    error: row.error,
    updatedAt: row.updated_at,
  };
}

/** The caller's projects, newest activity first. */
export async function listStudioProjects() {
  const s = await studioSession();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("studio_projects")
    .select(PROJECT_COLUMNS)
    .eq("instructor_id", s.user.id)
    .neq("stage", "archived")
    .order("updated_at", { ascending: false });
  if (error) return [];
  return data.map(mapProject);
}

/** One of the caller's projects, or null. */
export async function getStudioProject(projectId) {
  const s = await studioSession();
  if (!s) return null;
  const { data, error } = await s.supabase
    .from("studio_projects")
    .select(PROJECT_COLUMNS)
    .eq("id", projectId)
    .eq("instructor_id", s.user.id)
    .maybeSingle();
  if (error || !data) return null;
  return mapProject(data);
}

/**
 * @param {{ idea: string, language?: string, audience?: string, level?: string,
 *   title?: string, academyId?: string | null, settings?: object }} input
 */
export async function createStudioProject(input) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("studio_projects")
    .insert({
      instructor_id: s.user.id,
      academy_id: input.academyId ?? null,
      title: input.title ?? "",
      idea: input.idea,
      raw_input: input.idea,
      language: input.language ?? "ar",
      audience: input.audience ?? "",
      level: input.level ?? "beginner",
      settings: input.settings ?? {},
      stage: "idea",
    })
    .select(PROJECT_COLUMNS)
    .single();
  if (error) return studioFailure(error);
  return { ok: true, project: mapProject(data) };
}

const PROJECT_FIELDS = {
  title: "title",
  idea: "idea",
  language: "language",
  audience: "audience",
  level: "level",
  brief: "brief",
  syllabus: "syllabus",
  finalExam: "final_exam",
  settings: "settings",
  stage: "stage",
  courseId: "course_id",
  publishedAt: "published_at",
  academyId: "academy_id",
};

/** Partial update with camelCase keys (see PROJECT_FIELDS). Validate jsonb with schemas first. */
export async function updateStudioProject(projectId, patch) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = { updated_at: new Date().toISOString() };
  for (const [key, column] of Object.entries(PROJECT_FIELDS)) {
    if (patch[key] !== undefined) row[column] = patch[key];
  }
  const { data, error } = await s.supabase
    .from("studio_projects")
    .update(row)
    .eq("id", projectId)
    .eq("instructor_id", s.user.id)
    .select(PROJECT_COLUMNS)
    .maybeSingle();
  if (error) return studioFailure(error);
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, project: mapProject(data) };
}

export async function deleteStudioProject(projectId) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { error } = await s.supabase
    .from("studio_projects")
    .delete()
    .eq("id", projectId)
    .eq("instructor_id", s.user.id);
  if (error) return studioFailure(error);
  return { ok: true };
}

// --- Lessons --------------------------------------------------------------------------------

export async function listStudioLessons(projectId) {
  const s = await studioSession();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("studio_lessons")
    .select(LESSON_COLUMNS)
    .eq("project_id", projectId)
    .order("position", { ascending: true });
  if (error) return [];
  return data.map(mapLesson);
}

export async function getStudioLesson(lessonId) {
  const s = await studioSession();
  if (!s) return null;
  const { data, error } = await s.supabase
    .from("studio_lessons")
    .select(LESSON_COLUMNS)
    .eq("id", lessonId)
    .maybeSingle();
  if (error || !data) return null;
  return mapLesson(data);
}

/**
 * Make studio_lessons match the syllabus: one row per syllabus lesson (keyed by lesson id),
 * positions and titles refreshed, rows of lessons no longer in the syllabus deleted. Existing
 * generated content of kept lessons is preserved.
 * @param {string} projectId
 * @param {import("zod").infer<typeof import("@/lib/studio/schemas").SyllabusSchema>} syllabus
 */
export async function syncStudioLessons(projectId, syllabus) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const rows = [];
  let position = 0;
  for (const mod of syllabus.modules) {
    for (const lesson of mod.lessons) {
      rows.push({
        project_id: projectId,
        module_key: mod.id,
        lesson_key: lesson.id,
        position: position++,
        title: lesson.title,
      });
    }
  }
  const keys = rows.map((r) => r.lesson_key);
  const { error: delError } = await s.supabase
    .from("studio_lessons")
    .delete()
    .eq("project_id", projectId)
    .not("lesson_key", "in", `(${keys.map((k) => `"${k}"`).join(",") || '""'})`);
  if (delError) return studioFailure(delError);
  if (rows.length) {
    const { error } = await s.supabase
      .from("studio_lessons")
      .upsert(rows, { onConflict: "project_id,lesson_key" });
    if (error) return studioFailure(error);
  }
  return { ok: true, count: rows.length };
}

const LESSON_FIELDS = {
  title: "title",
  content: "content",
  contentStatus: "content_status",
  quiz: "quiz",
  quizStatus: "quiz_status",
  storyboard: "storyboard",
  storyboardStatus: "storyboard_status",
  error: "error",
};

/** Partial update with camelCase keys (see LESSON_FIELDS). */
export async function updateStudioLesson(lessonId, patch) {
  const s = await studioSession();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = { updated_at: new Date().toISOString() };
  for (const [key, column] of Object.entries(LESSON_FIELDS)) {
    if (patch[key] !== undefined) row[column] = patch[key];
  }
  const { data, error } = await s.supabase
    .from("studio_lessons")
    .update(row)
    .eq("id", lessonId)
    .select(LESSON_COLUMNS)
    .maybeSingle();
  if (error) return studioFailure(error);
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, lesson: mapLesson(data) };
}

/** Find the syllabus entry (module + lesson) of a lesson row. */
export function syllabusEntry(project, lesson) {
  const mod = project?.syllabus?.modules?.find((m) => m.id === lesson.moduleKey);
  const entry = mod?.lessons?.find((l) => l.id === lesson.lessonKey);
  return mod && entry ? { module: mod, lesson: entry } : null;
}

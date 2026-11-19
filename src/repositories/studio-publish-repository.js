import { STUDIO_BUCKET, studioFailure, studioSession } from "@/repositories/studio-repository";

/**
 * Data access for AI Studio → "publish as a SANAD course".
 *
 * Same rules as course-repository.js / quiz-repository.js: every query runs under the CALLER'S
 * session (publishable key + cookies) so RLS is the boundary — courses/materials/quizzes of the
 * caller's own academy, studio rows of the caller's own projects, and Storage policies keyed on
 * the first path segment (course id in "course-materials", project id in "studio-media").
 * Never the admin client.
 *
 * A publish makes dozens of queries, so the repository is bound to ONE session
 * (createPublishRepository(await studioSession())) instead of re-reading the user per query.
 * Every mutator returns { ok: true, ... } or { ok: false, reason }.
 */

export const COURSE_BUCKET = "course-materials";
const PUBLISH_JOB = "publish";

export { studioSession as publishSession };

const JOB_COLUMNS = "id, project_id, kind, status, progress, message, result, error, created_at, updated_at";

export function mapJob(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    status: row.status,
    progress: row.progress,
    message: row.message,
    result: row.result ?? null,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** @param {{ supabase: import("@supabase/supabase-js").SupabaseClient, user: { id: string } }} s */
export function createPublishRepository(s) {
  const db = s.supabase;
  const uid = s.user.id;

  /** Best effort: a leftover file is harmless, a thrown error here would hide the real result. */
  async function removeCourseFiles(paths) {
    const list = (paths ?? []).filter(Boolean);
    if (!list.length) return;
    try {
      await db.storage.from(COURSE_BUCKET).remove(list);
    } catch {
      // ignored
    }
  }

  return {
    userId: uid,

    /* ---------------------------------------------------------------- academies */

    async listAcademies() {
      const { data, error } = await db
        .from("academies")
        .select("id, name")
        .eq("instructor_id", uid)
        .order("created_at", { ascending: true });
      if (error) return [];
      return (data ?? []).map((a) => ({ id: a.id, name: a.name }));
    },

    /* ------------------------------------------------------------------ studio */

    /** Newest ready rendered video per lesson of the project. */
    async listReadyVideos(projectId) {
      const { data, error } = await db
        .from("studio_media")
        .select("id, lesson_id, storage_path, mime_type, duration_ms, meta, source_hash, updated_at")
        .eq("project_id", projectId)
        .eq("kind", "video")
        .eq("status", "ready")
        .not("storage_path", "is", null)
        .order("updated_at", { ascending: false });
      if (error) return [];
      const latest = new Map();
      for (const row of data ?? []) {
        if (!row.lesson_id || latest.has(row.lesson_id)) continue;
        latest.set(row.lesson_id, {
          id: row.id,
          lessonId: row.lesson_id,
          storagePath: row.storage_path,
          mimeType: row.mime_type,
          durationMs: row.duration_ms,
          sizeBytes: Number(row.meta?.sizeBytes ?? row.meta?.size ?? 0) || null,
          sourceHash: row.source_hash,
          updatedAt: row.updated_at,
        });
      }
      return [...latest.values()];
    },

    async latestPublishJob(projectId) {
      const { data, error } = await db
        .from("studio_jobs")
        .select(JOB_COLUMNS)
        .eq("project_id", projectId)
        .eq("kind", PUBLISH_JOB)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      return mapJob(data);
    },

    /** Newest job (any status) whose result is a mapping for this course. */
    async latestMappingJob(projectId, courseId) {
      const { data, error } = await db
        .from("studio_jobs")
        .select(JOB_COLUMNS)
        .eq("project_id", projectId)
        .eq("kind", PUBLISH_JOB)
        .eq("result->>courseId", courseId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      return mapJob(data);
    },

    async createPublishJob(projectId) {
      const { data, error } = await db
        .from("studio_jobs")
        .insert({ project_id: projectId, kind: PUBLISH_JOB, status: "running", progress: 0 })
        .select(JOB_COLUMNS)
        .single();
      if (error) return studioFailure(error);
      return { ok: true, job: mapJob(data) };
    },

    /** patch: { status?, progress?, message?, result?, error? } */
    async updatePublishJob(jobId, patch) {
      const row = { updated_at: new Date().toISOString() };
      for (const key of ["status", "progress", "message", "result", "error"]) {
        if (patch[key] !== undefined) row[key] = patch[key];
      }
      if (typeof row.message === "string") row.message = row.message.slice(0, 500);
      if (typeof row.error === "string") row.error = row.error.slice(0, 1000);
      const { error } = await db.from("studio_jobs").update(row).eq("id", jobId);
      if (error) return studioFailure(error);
      return { ok: true };
    },

    /* ----------------------------------------------------------------- courses */

    /** The caller's course, or null. */
    async getCourse(courseId) {
      const { data, error } = await db
        .from("courses")
        .select("id, title, status, academy_id")
        .eq("id", courseId)
        .eq("instructor_id", uid)
        .maybeSingle();
      if (error || !data) return null;
      return { id: data.id, title: data.title, status: data.status, academyId: data.academy_id };
    },

    async insertCourse({ academyId, title, description, category }) {
      const { data, error } = await db
        .from("courses")
        .insert({
          academy_id: academyId,
          instructor_id: uid,
          title,
          description,
          category,
          price: 0,
          status: "draft",
        })
        .select("id")
        .single();
      if (error) return studioFailure(error);
      return { ok: true, id: data.id };
    },

    async updateCourse(courseId, { title, description, category }) {
      const { data, error } = await db
        .from("courses")
        .update({ title, description, category })
        .eq("id", courseId)
        .eq("instructor_id", uid)
        .select("id");
      if (error) return studioFailure(error);
      if (!data?.length) return { ok: false, reason: "not_found" };
      return { ok: true };
    },

    /* --------------------------------------------------------------- materials */

    /** id -> file_url of the course's materials. */
    async courseMaterialPaths(courseId) {
      const { data, error } = await db
        .from("course_materials")
        .select("id, file_url")
        .eq("course_id", courseId);
      if (error) return null;
      return new Map((data ?? []).map((m) => [m.id, m.file_url]));
    },

    /** [{ id, order }] of every material of the course. */
    async courseMaterialOrders(courseId) {
      const { data, error } = await db.from("course_materials").select("id, order").eq("course_id", courseId);
      if (error) return null;
      return (data ?? []).map((m) => ({ id: m.id, order: m.order }));
    },

    /** Uploads a generated file into the course folder. */
    async uploadCourseFile(path, body, contentType) {
      const { error } = await db.storage
        .from(COURSE_BUCKET)
        .upload(path, body, { contentType, upsert: false, cacheControl: "3600" });
      if (error) return { ok: false, reason: storageReason(error) };
      return { ok: true };
    },

    /**
     * Copies a studio file (e.g. the rendered MP4) into the course folder. Server-side copy
     * across buckets first; if the Storage server refuses it, falls back to download + upload.
     */
    async copyStudioFileToCourse(sourcePath, destPath, contentType) {
      const copy = await db.storage
        .from(STUDIO_BUCKET)
        .copy(sourcePath, destPath, { destinationBucket: COURSE_BUCKET });
      if (!copy.error) return { ok: true, sizeBytes: null };

      const download = await db.storage.from(STUDIO_BUCKET).download(sourcePath);
      if (download.error || !download.data) return { ok: false, reason: storageReason(download.error) };
      const body = download.data;
      const upload = await db.storage
        .from(COURSE_BUCKET)
        .upload(destPath, body, { contentType, upsert: false, cacheControl: "3600" });
      if (upload.error) return { ok: false, reason: storageReason(upload.error) };
      return { ok: true, sizeBytes: typeof body.size === "number" ? body.size : null };
    },

    removeCourseFiles,

    async insertMaterial({ courseId, path, title, type, sizeBytes, mimeType, order }) {
      const { data, error } = await db
        .from("course_materials")
        .insert({
          course_id: courseId,
          type,
          file_url: path,
          title,
          size_bytes: sizeBytes ?? null,
          mime_type: mimeType || null,
          order,
        })
        .select("id")
        .single();
      if (error) return studioFailure(error);
      return { ok: true, id: data.id };
    },

    /** Points an existing material at a new file (same row id: student progress keeps it). */
    async replaceMaterialFile(materialId, courseId, { path, title, type, sizeBytes, mimeType, order }) {
      const { data, error } = await db
        .from("course_materials")
        .update({
          file_url: path,
          title,
          type,
          order,
          size_bytes: sizeBytes ?? null,
          mime_type: mimeType || null,
          extracted_content: null,
          // The new file must be (re)ingested; see recordMaterial / replaceMaterial.
          ai_status: "queued",
          ai_error: null,
        })
        .eq("id", materialId)
        .eq("course_id", courseId)
        .select("id");
      if (error) return studioFailure(error);
      if (!data?.length) return { ok: false, reason: "not_found" };
      return { ok: true };
    },

    async updateMaterialMeta(materialId, courseId, { title, order }) {
      const { data, error } = await db
        .from("course_materials")
        .update({ title, order })
        .eq("id", materialId)
        .eq("course_id", courseId)
        .select("id");
      if (error) return studioFailure(error);
      if (!data?.length) return { ok: false, reason: "not_found" };
      return { ok: true };
    },

    /** Deletes material rows and their files. */
    async deleteMaterials(courseId, ids) {
      if (!ids.length) return { ok: true };
      const { data, error } = await db
        .from("course_materials")
        .delete()
        .eq("course_id", courseId)
        .in("id", ids)
        .select("file_url");
      if (error) return studioFailure(error);
      await removeCourseFiles((data ?? []).map((m) => m.file_url));
      return { ok: true };
    },

    /* ----------------------------------------------------------------- quizzes */

    async courseQuizIds(courseId) {
      const { data, error } = await db.from("quizzes").select("id").eq("course_id", courseId);
      if (error) return null;
      return new Set((data ?? []).map((q) => q.id));
    },

    /** Created as a draft; publish it with setQuizStatus once its questions exist. */
    async insertQuiz({ courseId, title, duration }) {
      const { data, error } = await db
        .from("quizzes")
        .insert({
          course_id: courseId,
          title,
          duration_minutes: duration,
          is_ai_generated: true,
          status: "draft",
        })
        .select("id")
        .single();
      if (error) return studioFailure(error);
      return { ok: true, id: data.id };
    },

    async updateQuiz(quizId, courseId, { title, duration }) {
      const { data, error } = await db
        .from("quizzes")
        .update({ title, duration_minutes: duration, is_ai_generated: true })
        .eq("id", quizId)
        .eq("course_id", courseId)
        .select("id");
      if (error) return studioFailure(error);
      if (!data?.length) return { ok: false, reason: "not_found" };
      return { ok: true };
    },

    /** Status changes only after questions exist (a published quiz is never empty). */
    async setQuizStatus(quizId, courseId, status) {
      const { error } = await db
        .from("quizzes")
        .update({ status })
        .eq("id", quizId)
        .eq("course_id", courseId);
      if (error) return studioFailure(error);
      return { ok: true };
    },

    /**
     * Replaces a quiz's questions: inserts the new set first, then deletes the old rows, so a
     * published quiz is never empty in between. Past attempts keep their own snapshot.
     */
    async replaceQuizQuestions(quizId, rows) {
      const { data: old, error: readError } = await db.from("quiz_questions").select("id").eq("quiz_id", quizId);
      if (readError) return studioFailure(readError);
      const { error } = await db.from("quiz_questions").insert(rows.map((r) => ({ ...r, quiz_id: quizId })));
      if (error) return studioFailure(error);
      const oldIds = (old ?? []).map((q) => q.id);
      if (oldIds.length) {
        const { error: delError } = await db.from("quiz_questions").delete().in("id", oldIds);
        if (delError) return studioFailure(delError);
      }
      return { ok: true };
    },

    async deleteQuizzes(courseId, ids) {
      if (!ids.length) return { ok: true };
      const { error } = await db.from("quizzes").delete().eq("course_id", courseId).in("id", ids);
      if (error) return studioFailure(error);
      return { ok: true };
    },
  };
}

function storageReason(error) {
  const status = Number(error?.statusCode ?? error?.status ?? 0);
  const message = String(error?.message ?? "");
  if (status === 413 || /maximum allowed size|too large|payload/i.test(message)) return "too_large";
  if (status === 403 || /row-level security|unauthorized/i.test(message)) return "forbidden";
  if (status === 404 || /not found/i.test(message)) return "not_found";
  return "unavailable";
}

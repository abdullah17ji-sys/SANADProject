import { cache } from "react";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { canTransition, isPathInCourse } from "@/lib/courses/validation";

/**
 * Data access for the instructor side of Courses.
 *
 * Every query runs under the CALLER'S session (publishable key + cookies), so
 * RLS is the real boundary: ownership of the academy/course row. The explicit
 * `instructor_id` filters below are for correctness of the instructor view
 * (RLS also returns other academies' public courses), not for security.
 *
 * Never use the admin client here.
 *
 * Every mutator returns { ok: true, ... } or { ok: false, reason }.
 */

const BUCKET = "course-materials";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

function failure(error) {
  if (!error) return { ok: false, reason: "unknown" };
  // 42501 = RLS rejected the row; 23514 = CHECK constraint; 23505 = unique
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "23514" || error.code === "22P02")
    return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unknown" };
}

/* ------------------------------------------------------------------ academies */

export async function listOwnAcademies() {
  const s = await session();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("academies")
    .select("id, name, visibility, maintenance_mode")
    .eq("instructor_id", s.user.id)
    .order("created_at", { ascending: true });
  if (error) return [];
  return (data ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    visible: Boolean(a.visibility),
    maintenance: Boolean(a.maintenance_mode),
  }));
}

/**
 * Minimal academy creation so an instructor can start adding courses.
 * The full Academy setup page (branding, slug, visibility) is a separate feature.
 */
export async function createAcademy(name) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("academies")
    .insert({ instructor_id: s.user.id, name })
    .select("id")
    .single();
  if (error) return failure(error);
  return { ok: true, id: data.id };
}

export async function setAcademyVisibility(academyId, visible) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("academies")
    .update({ visibility: visible })
    .eq("id", academyId)
    .eq("instructor_id", s.user.id)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

/* -------------------------------------------------------------------- courses */

export async function listOwnCourses() {
  const s = await session();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("courses")
    .select(
      "id, title, category, price, status, created_at, academy_id, " +
        "academies(name, visibility), course_materials(count), enrollments(count)",
    )
    .eq("instructor_id", s.user.id)
    .order("created_at", { ascending: false });
  if (error) return [];
  return (data ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    category: c.category,
    price: Number(c.price),
    status: c.status,
    createdAt: c.created_at,
    academyId: c.academy_id,
    academyName: c.academies?.name ?? "",
    academyVisible: Boolean(c.academies?.visibility),
    materialCount: c.course_materials?.[0]?.count ?? 0,
    studentCount: c.enrollments?.[0]?.count ?? 0,
  }));
}

/** One course the caller owns, with its materials in order. null = not found / not yours. */
export const getOwnCourse = cache(async function getOwnCourse(courseId) {
  const s = await session();
  if (!s) return null;
  const { data, error } = await s.supabase
    .from("courses")
    .select(
      "id, title, description, category, price, status, created_at, " +
        "academies(id, name, visibility, maintenance_mode), " +
        "course_materials(id, title, type, file_url, order, size_bytes, mime_type, created_at, ai_enabled, ai_status, ai_error), " +
        "enrollments(count), quizzes(count)",
    )
    .eq("id", courseId)
    .eq("instructor_id", s.user.id)
    .order("order", { referencedTable: "course_materials", ascending: true })
    .order("created_at", {
      referencedTable: "course_materials",
      ascending: true,
    })
    .maybeSingle();
  if (error || !data) return null;

  const materials = data.course_materials ?? [];
  let urls = {};
  if (materials.length) {
    const { data: signed } = await s.supabase.storage
      .from(BUCKET)
      .createSignedUrls(
        materials.map((m) => m.file_url),
        SIGNED_URL_TTL_SECONDS,
      );
    for (const item of signed ?? [])
      if (item?.path && item.signedUrl) urls[item.path] = item.signedUrl;
  }

  // FR72: progress of AI extraction jobs still running (owner-readable under RLS).
  const progress = {};
  if (
    materials.some(
      (m) => m.ai_status === "queued" || m.ai_status === "processing",
    )
  ) {
    const { data: jobs } = await s.supabase
      .from("material_ingestion_jobs")
      .select("material_id, pages_done, pages_total")
      .eq("course_id", courseId)
      .in("status", ["queued", "processing"]);
    for (const j of jobs ?? [])
      progress[j.material_id] = {
        pagesDone: j.pages_done,
        pagesTotal: j.pages_total,
      };
  }

  return {
    id: data.id,
    title: data.title,
    description: data.description ?? "",
    category: data.category ?? "",
    price: Number(data.price),
    status: data.status,
    createdAt: data.created_at,
    academy: data.academies
      ? {
          id: data.academies.id,
          name: data.academies.name,
          visible: Boolean(data.academies.visibility),
          maintenance: Boolean(data.academies.maintenance_mode),
        }
      : null,
    studentCount: data.enrollments?.[0]?.count ?? 0,
    quizCount: data.quizzes?.[0]?.count ?? 0,
    materials: materials.map((m) => ({
      id: m.id,
      title: m.title || m.file_url.split("/").pop(),
      type: m.type,
      order: m.order,
      sizeBytes: m.size_bytes,
      mimeType: m.mime_type,
      createdAt: m.created_at,
      url: urls[m.file_url] ?? null,
      ai: {
        enabled: m.ai_enabled,
        status: m.ai_status,
        error: m.ai_error,
        progress: progress[m.id] ?? null,
      },
    })),
  };
});

export async function createCourse({
  academyId,
  title,
  description,
  category,
  price,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("courses")
    .insert({
      academy_id: academyId,
      instructor_id: s.user.id,
      title,
      description,
      category,
      price,
      status: "draft",
    })
    .select("id")
    .single();
  if (error) return failure(error);
  return { ok: true, id: data.id };
}

export async function updateCourse({
  courseId,
  title,
  description,
  category,
  price,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("courses")
    .update({ title, description, category, price })
    .eq("id", courseId)
    .eq("instructor_id", s.user.id)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

async function ownCourseSummary(s, courseId) {
  const { data, error } = await s.supabase
    .from("courses")
    .select("id, status, enrollments(count), course_materials(file_url)")
    .eq("id", courseId)
    .eq("instructor_id", s.user.id)
    .maybeSingle();
  if (error || !data) return null;
  return {
    status: data.status,
    studentCount: data.enrollments?.[0]?.count ?? 0,
    paths: (data.course_materials ?? []).map((m) => m.file_url),
  };
}

export async function setCourseStatus(courseId, nextStatus) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const course = await ownCourseSummary(s, courseId);
  if (!course) return { ok: false, reason: "not_found" };
  if (!canTransition(course.status, nextStatus))
    return { ok: false, reason: "invalid_transition" };
  // Taking a course back to draft would hide it from students who already joined.
  if (nextStatus === "draft" && course.studentCount > 0)
    return { ok: false, reason: "has_students" };

  const { data, error } = await s.supabase
    .from("courses")
    .update({ status: nextStatus })
    .eq("id", courseId)
    .eq("instructor_id", s.user.id)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

/**
 * Deletes a course only while nobody is enrolled (the DB policy enforces the
 * same rule). Once students exist, the course must be archived instead, which
 * keeps their certificates and history.
 */
export async function deleteCourse(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const course = await ownCourseSummary(s, courseId);
  if (!course) return { ok: false, reason: "not_found" };
  if (course.studentCount > 0) return { ok: false, reason: "has_students" };

  const { data, error } = await s.supabase
    .from("courses")
    .delete()
    .eq("id", courseId)
    .eq("instructor_id", s.user.id)
    .select("id");
  if (error) return failure(error);
  // 0 rows with no error = the policy refused (a student joined in between).
  if (!data?.length) return { ok: false, reason: "has_students" };

  // The DB cascade removes material rows but never Storage objects.
  if (course.paths.length)
    await s.supabase.storage.from(BUCKET).remove(course.paths);
  return { ok: true };
}

/* ------------------------------------------------------------------ materials */

/**
 * Records a file the browser already uploaded to Storage.
 * The upload itself is guarded by Storage RLS (only the owner can write into
 * `<courseId>/`); here we re-check the path so a row can't point elsewhere.
 */
export async function addMaterial({
  courseId,
  path,
  title,
  type,
  sizeBytes,
  mimeType,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!isPathInCourse(path, courseId)) return { ok: false, reason: "invalid" };

  const { data: last, error: lastError } = await s.supabase
    .from("course_materials")
    .select("order")
    .eq("course_id", courseId)
    .order("order", { ascending: false })
    .limit(1);
  if (lastError) return failure(lastError);
  const nextOrder = last?.length ? last[0].order + 1 : 0;

  const { data, error } = await s.supabase
    .from("course_materials")
    .insert({
      course_id: courseId,
      type,
      file_url: path,
      title,
      size_bytes: sizeBytes ?? null,
      mime_type: mimeType || null,
      order: nextOrder,
    })
    .select("id")
    .single();
  if (error) return failure(error);
  return { ok: true, id: data.id };
}

/** Removes a file the browser uploaded but that could not be recorded. Best effort. */
export async function discardUpload(courseId, path) {
  const s = await session();
  if (!s || !isPathInCourse(path, courseId)) return;
  await s.supabase.storage.from(BUCKET).remove([path]);
}

export async function deleteMaterial(materialId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data: row, error: readError } = await s.supabase
    .from("course_materials")
    .select("id, file_url, course_id, courses!inner(instructor_id)")
    .eq("id", materialId)
    .eq("courses.instructor_id", s.user.id)
    .maybeSingle();
  if (readError) return failure(readError);
  if (!row) return { ok: false, reason: "not_found" };

  const { data, error } = await s.supabase
    .from("course_materials")
    .delete()
    .eq("id", materialId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };

  await s.supabase.storage.from(BUCKET).remove([row.file_url]);
  return { ok: true, courseId: row.course_id };
}

/**
 * FR10 — replace a material's file. The browser has already uploaded the new
 * file into the course folder; we point the row at it, reset the AI-extracted
 * text (it described the old file), then remove the old object.
 */
export async function replaceMaterial({
  materialId,
  path,
  type,
  sizeBytes,
  mimeType,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };

  const { data: row, error: readError } = await s.supabase
    .from("course_materials")
    .select("id, file_url, course_id, courses!inner(instructor_id)")
    .eq("id", materialId)
    .eq("courses.instructor_id", s.user.id)
    .maybeSingle();
  if (readError) return failure(readError);
  if (!row) return { ok: false, reason: "not_found" };
  if (!isPathInCourse(path, row.course_id))
    return { ok: false, reason: "invalid" };

  const { data, error } = await s.supabase
    .from("course_materials")
    .update({
      file_url: path,
      type,
      size_bytes: sizeBytes ?? null,
      mime_type: mimeType || null,
      extracted_content: null,
      // FR72: the new file must be ingested; the old chunks stay live until it is. Set here
      // so a failed enqueue is still picked up by the worker route's orphan sweep.
      ai_status: "queued",
      ai_error: null,
    })
    .eq("id", materialId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };

  if (row.file_url !== path)
    await s.supabase.storage.from(BUCKET).remove([row.file_url]);
  return { ok: true, courseId: row.course_id };
}

async function ownMaterial(s, materialId) {
  const { data, error } = await s.supabase
    .from("course_materials")
    .select("id, course_id, courses!inner(instructor_id)")
    .eq("id", materialId)
    .eq("courses.instructor_id", s.user.id)
    .maybeSingle();
  if (error) return { error };
  return { row: data };
}

/** The owner's own material (FR72 retry needs to know the caller may touch it). */
export async function getOwnMaterial(materialId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { row, error } = await ownMaterial(s, materialId);
  if (error) return failure(error);
  if (!row) return { ok: false, reason: "not_found" };
  return { ok: true, courseId: row.course_id };
}

/**
 * FR72 / FR08 — the per-material "AI content extraction" switch. Switching off hides
 * the material's chunks from retrieval at once (filtered on ai_enabled); its chunks are
 * kept so switching back on doesn't re-embed an unchanged file.
 */
export async function setMaterialAiEnabled(materialId, enabled) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { row, error: readError } = await ownMaterial(s, materialId);
  if (readError) return failure(readError);
  if (!row) return { ok: false, reason: "not_found" };

  const { data, error } = await s.supabase
    .from("course_materials")
    .update({
      ai_enabled: enabled,
      // "queued" in the same write: if the enqueue then fails, the worker route's orphan
      // sweep still finds it.
      ai_status: enabled ? "queued" : "disabled",
      ai_error: null,
      ai_updated_at: new Date().toISOString(),
    })
    .eq("id", materialId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true, courseId: row.course_id };
}

/** Saves a new order. `orderedIds` must be exactly this course's material ids. */
export async function reorderMaterials(courseId, orderedIds) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const course = await ownCourseSummary(s, courseId);
  if (!course) return { ok: false, reason: "not_found" };

  const { data: rows, error } = await s.supabase
    .from("course_materials")
    .select("id")
    .eq("course_id", courseId);
  if (error) return failure(error);

  const current = new Set((rows ?? []).map((r) => r.id));
  const wanted = new Set(orderedIds);
  if (
    current.size !== wanted.size ||
    orderedIds.length !== wanted.size ||
    [...current].some((id) => !wanted.has(id))
  ) {
    return { ok: false, reason: "stale" };
  }

  for (let i = 0; i < orderedIds.length; i++) {
    const { error: upError } = await s.supabase
      .from("course_materials")
      .update({ order: i })
      .eq("id", orderedIds[i])
      .eq("course_id", courseId);
    if (upError) return failure(upError);
  }
  return { ok: true };
}

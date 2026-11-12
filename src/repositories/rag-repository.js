import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { onAcademySite } from "@/lib/academies/host-context";

/**
 * Data access for the RAG layer, under the CALLER'S session (publishable key + cookies).
 *
 * RLS is the real boundary: course_chunks / material_ingestion_jobs are readable only by
 * the course owner and enrolled students, and match_course_chunks is SECURITY INVOKER.
 * The explicit checks here pick the right error for the caller; they are not the security.
 *
 * Never use the admin client here. (Ingestion writes live in ingestion-repository.js.)
 *
 * Every function returns { ok: true, ... } or { ok: false, reason }.
 */

async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

/**
 * Who the caller is for this course. Owners and enrolled students get through;
 * everyone else gets "forbidden" (or "not_found" when the course is invisible to them).
 * @returns {Promise<{ ok: true, supabase: any, user: any, role: "owner" | "student",
 *   course: { id: string, title: string, status: string, academyId: string } } | { ok: false, reason: string }>}
 */
export async function getCourseAccess(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  return accessFor(s, courseId);
}

/** Same as getCourseAccess, starting from a material id (its course decides). */
export async function getMaterialAccess(materialId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data: material, error } = await s.supabase
    .from("course_materials")
    .select("id, course_id")
    .eq("id", materialId)
    .maybeSingle();
  // RLS hides materials of courses the caller is not enrolled in: same "not_found".
  if (error || !material) return { ok: false, reason: "not_found" };
  return accessFor(s, material.course_id);
}

async function accessFor(s, courseId) {
  const [{ data: course, error }, { data: enrollment }] = await Promise.all([
    s.supabase
      .from("courses")
      .select("id, title, status, academy_id, instructor_id")
      .eq("id", courseId)
      .maybeSingle(),
    s.supabase
      .from("enrollments")
      .select("id")
      .eq("course_id", courseId)
      .eq("student_id", s.user.id)
      .maybeSingle(),
  ]);
  if (error || !course) return { ok: false, reason: "not_found" };

  // The owner role exists on SANAD only; on an academy site the owner is a student there.
  const ownerHere =
    course.instructor_id === s.user.id && !(await onAcademySite());
  const role = ownerHere ? "owner" : enrollment ? "student" : null;
  if (!role) return { ok: false, reason: "forbidden" };

  return {
    ok: true,
    supabase: s.supabase,
    user: s.user,
    role,
    course: {
      id: course.id,
      title: course.title,
      status: course.status,
      academyId: course.academy_id,
    },
  };
}

/** Calls match_course_chunks (hybrid search). `embedding` is a pgvector literal or null. */
export async function matchCourseChunks(
  supabase,
  { courseId, embedding, queryText, k, materialIds, vectorWeight, textWeight },
) {
  const { data, error } = await supabase.rpc("match_course_chunks", {
    p_course_id: courseId,
    p_query_embedding: embedding,
    p_query_text: queryText,
    p_match_count: k,
    p_material_ids: materialIds?.length ? materialIds : null,
    p_vector_weight: vectorWeight ?? 1,
    p_text_weight: textWeight ?? 1,
  });
  if (error) return { ok: false, reason: "unknown", error };
  return { ok: true, rows: data ?? [] };
}

/**
 * The material plus its LIVE chunks (file_hash = ai_active_hash) in document order.
 * Returns an empty list while a material has no live version yet.
 */
export async function listLiveMaterialChunks(supabase, materialId) {
  const { data: material, error } = await supabase
    .from("course_materials")
    .select("id, title, course_id, ai_enabled, ai_active_hash")
    .eq("id", materialId)
    .maybeSingle();
  if (error || !material) return { ok: false, reason: "not_found" };
  if (!material.ai_enabled || !material.ai_active_hash)
    return { ok: true, material, chunks: [] };

  const { data: chunks, error: chunkError } = await supabase
    .from("course_chunks")
    .select(
      "id, chunk_index, content, overlap_chars, page_start, page_end, heading_path, token_count",
    )
    .eq("material_id", materialId)
    .eq("file_hash", material.ai_active_hash)
    .order("chunk_index", { ascending: true });
  if (chunkError) return { ok: false, reason: "unknown" };
  return { ok: true, material, chunks: chunks ?? [] };
}

/** Every material of a course with its AI state and the progress of its active job. */
export async function listMaterialAiStatus(supabase, courseId) {
  const [{ data: materials, error }, { data: jobs }] = await Promise.all([
    supabase
      .from("course_materials")
      .select(
        "id, title, type, file_url, order, created_at, ai_enabled, ai_status, ai_error, ai_active_hash, ai_updated_at",
      )
      .eq("course_id", courseId)
      .order("order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("material_ingestion_jobs")
      .select("material_id, pages_done, pages_total, chunks_total")
      .eq("course_id", courseId)
      .in("status", ["queued", "processing"]),
  ]);
  if (error) return { ok: false, reason: "unknown" };
  return { ok: true, materials: materials ?? [], jobs: jobs ?? [] };
}

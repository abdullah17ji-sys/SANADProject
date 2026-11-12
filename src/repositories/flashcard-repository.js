import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Data access for key concepts / flashcards (FR73, FR76).
 *
 * Reads and a student's own review marks run under the CALLER'S session (RLS: owner or
 * enrolled student, and only their own reviews). Concept sets are written by the server
 * through the service role, after the service has authorized the caller for the course.
 *
 * Every function returns { ok: true, ... } or { ok: false, reason }.
 */

// A "generating" claim older than this is considered dead (its request timed out).
const STALE_CLAIM_MS = 3 * 60 * 1000;
export const MAX_CONCEPT_ATTEMPTS = 3;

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
 * The course's flashcard deck as the caller sees it: AI-readable materials, the state of
 * each material's concept set, the live cards (current file version only) and the caller's
 * own review marks.
 */
export async function getCourseDeck(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };

  const [materials, sets, concepts, reviews] = await Promise.all([
    s.supabase
      .from("course_materials")
      .select(
        "id, title, file_url, order, created_at, ai_enabled, ai_status, ai_active_hash",
      )
      .eq("course_id", courseId)
      .order("order", { ascending: true })
      .order("created_at", { ascending: true }),
    s.supabase
      .from("material_concept_sets")
      .select("material_id, source_hash, status, attempts, updated_at")
      .eq("course_id", courseId),
    s.supabase
      .from("material_concepts")
      .select(
        "id, material_id, source_hash, position, term, question, explanation, page_start",
      )
      .eq("course_id", courseId)
      .order("position", { ascending: true }),
    s.supabase
      .from("flashcard_reviews")
      .select("concept_id, status, review_count, updated_at")
      .eq("course_id", courseId)
      .eq("student_id", s.user.id),
  ]);
  if (materials.error || sets.error || concepts.error)
    return { ok: false, reason: "unknown" };

  return {
    ok: true,
    userId: s.user.id,
    materials: (materials.data ?? []).map((m) => ({
      id: m.id,
      title: m.title || m.file_url.split("/").pop(),
      aiEnabled: m.ai_enabled,
      aiStatus: m.ai_status,
      activeHash: m.ai_active_hash,
    })),
    sets: sets.data ?? [],
    concepts: concepts.data ?? [],
    reviews: reviews.data ?? [],
  };
}

/** Marks one card for the caller. RLS checks the card belongs to a course they can read. */
export async function saveReview({ courseId, conceptId, status }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data: existing } = await s.supabase
    .from("flashcard_reviews")
    .select("review_count")
    .eq("student_id", s.user.id)
    .eq("concept_id", conceptId)
    .maybeSingle();
  const { error } = await s.supabase.from("flashcard_reviews").upsert(
    {
      student_id: s.user.id,
      concept_id: conceptId,
      course_id: courseId,
      status,
      review_count: (existing?.review_count ?? 0) + 1,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "student_id,concept_id" },
  );
  if (error) return { ok: false, reason: "forbidden" };
  return { ok: true };
}

/** Clears the caller's marks in one course ("start over"). */
export async function resetReviews(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { error } = await s.supabase
    .from("flashcard_reviews")
    .delete()
    .eq("student_id", s.user.id)
    .eq("course_id", courseId);
  if (error) return { ok: false, reason: "unknown" };
  return { ok: true };
}

/**
 * Claims the right to generate concepts for one material version, so two students opening
 * the deck at once don't both spend a model request. Returns claimed: false when a fresh
 * claim exists, the set is already ready for this version, or it failed too often.
 */
export async function claimConceptSet({
  materialId,
  courseId,
  sourceHash,
  now = Date.now(),
}) {
  const admin = createAdminClient();
  const { data: current, error } = await admin
    .from("material_concept_sets")
    .select("source_hash, status, attempts, updated_at")
    .eq("material_id", materialId)
    .maybeSingle();
  if (error) return { ok: false, reason: "unknown" };

  const sameVersion = current?.source_hash === sourceHash;
  if (sameVersion && current.status === "ready")
    return { ok: true, claimed: false };
  if (
    sameVersion &&
    current.status === "generating" &&
    now - new Date(current.updated_at).getTime() < STALE_CLAIM_MS
  )
    return { ok: true, claimed: false };
  if (
    sameVersion &&
    current.status === "failed" &&
    current.attempts >= MAX_CONCEPT_ATTEMPTS
  )
    return { ok: true, claimed: false };

  const attempts = sameVersion ? current.attempts + 1 : 1;
  const row = {
    material_id: materialId,
    course_id: courseId,
    source_hash: sourceHash,
    status: "generating",
    error: null,
    attempts,
    updated_at: new Date(now).toISOString(),
  };
  // Conditional write: only if the row is still what we read (no one claimed in between).
  const query = current
    ? admin
        .from("material_concept_sets")
        .update(row)
        .eq("material_id", materialId)
        .eq("updated_at", current.updated_at)
        .select("material_id")
    : admin.from("material_concept_sets").insert(row).select("material_id");
  const { data, error: writeError } = await query;
  if (writeError || !data?.length) return { ok: true, claimed: false };
  return { ok: true, claimed: true, attempts };
}

/** Replaces the material's concepts with a new set and marks it ready. */
export async function saveConceptSet({
  materialId,
  courseId,
  sourceHash,
  concepts,
}) {
  const admin = createAdminClient();
  const { error: deleteError } = await admin
    .from("material_concepts")
    .delete()
    .eq("material_id", materialId);
  if (deleteError) return { ok: false, reason: "unknown" };

  if (concepts.length) {
    const { error } = await admin.from("material_concepts").insert(
      concepts.map((c, position) => ({
        material_id: materialId,
        course_id: courseId,
        source_hash: sourceHash,
        position,
        term: c.term,
        question: c.question,
        explanation: c.explanation,
        page_start: c.page,
        page_end: c.page,
      })),
    );
    if (error) return { ok: false, reason: "unknown" };
  }
  const { error } = await admin
    .from("material_concept_sets")
    .update({
      status: "ready",
      error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("material_id", materialId)
    .eq("source_hash", sourceHash);
  if (error) return { ok: false, reason: "unknown" };
  return { ok: true };
}

/** Records a failed generation; it may be retried until MAX_CONCEPT_ATTEMPTS. */
export async function failConceptSet({ materialId, sourceHash, code }) {
  const admin = createAdminClient();
  await admin
    .from("material_concept_sets")
    .update({
      status: "failed",
      error: String(code).slice(0, 100),
      updated_at: new Date().toISOString(),
    })
    .eq("material_id", materialId)
    .eq("source_hash", sourceHash);
}

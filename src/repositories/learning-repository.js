import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { currentAcademySlug } from "@/repositories/academy-repository";
import { onAcademySite } from "@/lib/academies/host-context";

/**
 * Data access for the STUDENT side of courses: browse, enroll, leave, learn.
 *
 * Runs under the caller's own session, so RLS decides everything:
 *   - courses: visible when published in a visible academy, or when the caller
 *     is enrolled (private.is_enrolled), or owns it
 *   - enrollments INSERT: only free (price = 0), published courses of a visible
 *     academy that is not in maintenance mode, and only for yourself
 *   - course_materials / storage: only for enrolled students and the owner
 *   - progress: students only READ their own row; writes go through the
 *     set_material_completion() function, which checks the enrollment and
 *     computes the percentage on the server
 * The explicit filters below make the lists correct; they are not the security.
 */

const BUCKET = "course-materials";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
const CATALOG_LIMIT = 60;

async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

/** A stored progress_percent (numeric, may come back as a string) as a whole 0–100 number. */
export function toPercent(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

/** Escapes LIKE wildcards so a search for "100%" doesn't match everything. */
export function escapeLike(text) {
  return String(text ?? "").replace(/[\\%_]/g, (c) => "\\" + c);
}

/**
 * Why a student can't enroll, worked out from what they can see, so the UI can
 * explain it. RLS is still the gate; this only picks the message.
 */
export function enrollBlockReason(course) {
  if (!course) return "not_found";
  if (course.isOwner) return "owner";
  if (course.status !== "published") return "unavailable";
  if (!course.academy || !course.academy.visible) return "unavailable";
  if (course.academy.maintenance) return "maintenance";
  if (course.price > 0) return "paid";
  return null;
}

export async function listCatalog(search = "") {
  const s = await session();
  if (!s) return [];

  let query = s.supabase
    .from("courses")
    .select(
      "id, title, description, category, price, instructor_id, created_at, " +
        "academies!inner(id, name, visibility, maintenance_mode)",
    )
    .eq("status", "published")
    .eq("academies.visibility", true)
    .order("created_at", { ascending: false })
    .limit(CATALOG_LIMIT);

  const academySlug = await currentAcademySlug();
  if (academySlug) query = query.eq("academies.url_slug", academySlug);

  const q = String(search ?? "")
    .trim()
    .slice(0, 80);
  if (q) query = query.ilike("title", `%${escapeLike(q)}%`);

  const [{ data, error }, { data: mine }] = await Promise.all([
    query,
    s.supabase
      .from("enrollments")
      .select("course_id")
      .eq("student_id", s.user.id),
  ]);
  if (error) return [];

  const studentSite = Boolean(academySlug);
  const enrolled = new Set((mine ?? []).map((e) => e.course_id));
  return (data ?? []).map((c) => ({
    id: c.id,
    title: c.title,
    description: c.description ?? "",
    category: c.category ?? "",
    price: Number(c.price),
    academyName: c.academies?.name ?? "",
    maintenance: Boolean(c.academies?.maintenance_mode),
    // On an academy site the owner is a student like anyone else.
    isOwner: !studentSite && c.instructor_id === s.user.id,
    isEnrolled: enrolled.has(c.id),
  }));
}

export async function listMyLearning() {
  const s = await session();
  if (!s) return [];
  const [{ data, error }, { data: progressRows }] = await Promise.all([
    s.supabase
      .from("enrollments")
      .select(
        "id, enrolled_at, status, courses(id, title, category, status, academies(name))",
      )
      .eq("student_id", s.user.id)
      .order("enrolled_at", { ascending: false }),
    s.supabase
      .from("progress")
      .select("course_id, progress_percent")
      .eq("student_id", s.user.id),
  ]);
  if (error) return [];
  // No progress row yet = nothing completed = 0%.
  const percentByCourse = new Map(
    (progressRows ?? []).map((p) => [
      p.course_id,
      toPercent(p.progress_percent),
    ]),
  );
  return (data ?? [])
    .filter((e) => e.courses)
    .map((e) => ({
      enrollmentId: e.id,
      enrolledAt: e.enrolled_at,
      done: e.status === "done",
      courseId: e.courses.id,
      title: e.courses.title,
      category: e.courses.category ?? "",
      archived: e.courses.status === "archived",
      academyName: e.courses.academies?.name ?? "",
      progressPercent: percentByCourse.get(e.courses.id) ?? 0,
    }));
}

/** A course as a student sees it. null when it doesn't exist or isn't visible to them. */
export async function getCourseForStudent(courseId) {
  const s = await session();
  if (!s) return null;

  const [{ data: c, error }, { data: enrollment }, { data: progress }] =
    await Promise.all([
      s.supabase
        .from("courses")
        .select(
          "id, title, description, category, price, status, instructor_id, " +
            "academies(id, name, visibility, maintenance_mode, terms_of_service), " +
            "course_materials(id, title, type, file_url, mime_type, order, size_bytes, created_at)",
        )
        .eq("id", courseId)
        .order("order", {
          referencedTable: "course_materials",
          ascending: true,
        })
        .order("created_at", {
          referencedTable: "course_materials",
          ascending: true,
        })
        .maybeSingle(),
      s.supabase
        .from("enrollments")
        .select("id, enrolled_at, status")
        .eq("course_id", courseId)
        .eq("student_id", s.user.id)
        .maybeSingle(),
      s.supabase
        .from("progress")
        .select("completed_materials, progress_percent")
        .eq("course_id", courseId)
        .eq("student_id", s.user.id)
        .maybeSingle(),
    ]);
  if (error || !c) return null;

  // On an academy site the owner acts as a student (preview and owner tools live on SANAD).
  const isOwner = !(await onAcademySite()) && c.instructor_id === s.user.id;
  const isEnrolled = Boolean(enrollment);
  // Materials come back only when RLS allows (enrolled or owner). Never show
  // them otherwise, even if a policy were ever loosened by mistake.
  const materials = isEnrolled || isOwner ? (c.course_materials ?? []) : [];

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

  // Progress is only meaningful for an enrolled student (the owner previews, they don't progress).
  const completed = new Set(
    isEnrolled && Array.isArray(progress?.completed_materials)
      ? progress.completed_materials
      : [],
  );

  const course = {
    id: c.id,
    title: c.title,
    description: c.description ?? "",
    category: c.category ?? "",
    price: Number(c.price),
    status: c.status,
    isOwner,
    isEnrolled,
    enrolledAt: enrollment?.enrolled_at ?? null,
    academy: c.academies
      ? {
          id: c.academies.id,
          name: c.academies.name,
          visible: Boolean(c.academies.visibility),
          maintenance: Boolean(c.academies.maintenance_mode),
          terms: c.academies.terms_of_service ?? "",
        }
      : null,
    materials: materials.map((m) => ({
      id: m.id,
      title: m.title || m.file_url.split("/").pop(),
      type: m.type,
      fileName: m.file_url.split("/").pop(),
      mimeType: m.mime_type ?? null,
      sizeBytes: m.size_bytes,
      url: urls[m.file_url] ?? null,
      completed: completed.has(m.id),
    })),
    progress: isEnrolled
      ? {
          percent: toPercent(progress?.progress_percent),
          completedCount: materials.filter((m) => completed.has(m.id)).length,
          totalCount: materials.length,
        }
      : null,
  };
  course.blockReason = isEnrolled ? null : enrollBlockReason(course);
  return course;
}

export async function enroll(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };

  const { error } = await s.supabase
    .from("enrollments")
    .insert({ student_id: s.user.id, course_id: courseId });

  if (!error) return { ok: true };
  if (error.code === "23505") return { ok: true }; // already enrolled (double click)
  if (error.code === "42501") {
    // RLS refused: re-read the course to explain why.
    const course = await getCourseForStudent(courseId);
    return { ok: false, reason: enrollBlockReason(course) ?? "unavailable" };
  }
  return { ok: false, reason: "unknown" };
}

/**
 * Marks one material done / not done for the caller. The database function
 * takes the student from the session (never from the client), checks the
 * enrollment and recomputes the percentage itself.
 */
export async function setMaterialCompletion(materialId, completed) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase.rpc("set_material_completion", {
    p_material_id: materialId,
    p_completed: Boolean(completed),
  });
  if (!error) return { ok: true, percent: toPercent(data) };
  if (error.code === "42501") return { ok: false, reason: "not_enrolled" };
  if (error.code === "P0002") return { ok: false, reason: "not_found" };
  return { ok: false, reason: "unknown" };
}

/** Leaving deletes only the caller's own enrollment (RLS: student_id = auth.uid()). */
export async function leave(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("enrollments")
    .delete()
    .eq("course_id", courseId)
    .eq("student_id", s.user.id)
    .select("id");
  if (error) return { ok: false, reason: "unknown" };
  if (!data?.length) return { ok: false, reason: "not_enrolled" };
  return { ok: true };
}

/**
 * The academies the caller studies in (through their enrollments), for SANAD's own
 * dashboard: students learn on each academy's site, so SANAD only links out to them.
 */
export async function listMyAcademies() {
  const s = await session();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("enrollments")
    .select(
      "course_id, courses(id, academies(id, name, url_slug, tagline, branding))",
    )
    .eq("student_id", s.user.id);
  if (error) return [];
  const byId = new Map();
  for (const e of data ?? []) {
    const a = e.courses?.academies;
    if (!a?.url_slug) continue;
    const entry = byId.get(a.id) ?? {
      id: a.id,
      name: a.name,
      slug: a.url_slug,
      tagline: a.tagline ?? "",
      logoUrl: a.branding?.logo_path
        ? s.supabase.storage
            .from("academy-branding")
            .getPublicUrl(a.branding.logo_path).data.publicUrl
        : null,
      primaryColor: a.branding?.primary_color ?? null,
      courseCount: 0,
    };
    entry.courseCount++;
    byId.set(a.id, entry);
  }
  return [...byId.values()].sort((x, y) => x.name.localeCompare(y.name));
}

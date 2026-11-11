import { headers } from "next/headers";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { slugFromHost, requestHost } from "@/lib/academies/url";
import { isLogoPathInAcademy } from "@/lib/academies/validation";
import { isPublicSlug, publicPageMode } from "@/lib/academies/public-page";

/**
 * Academy / enrollment access checks.
 *
 * THE RULE: "instructor" is not a user-level role, it is OWNERSHIP OF A ROW.
 *
 * Do NOT gate anything on `profiles.role`. Per the schema decision, that column
 * is a leftover default label, not a real permission, and RLS does not consult
 * it. An account is an instructor because it owns an academy
 * (`academies.instructor_id = auth.uid()`), and a student because it has
 * enrollments (`enrollments.student_id = auth.uid()`).
 *
 * The same account is routinely BOTH at once: someone can run their own academy
 * and be enrolled as a student in someone else's. So the question is never
 * "what is this user?" but "what can this user do in this context?".
 *
 * Every query below runs under the caller's own session, so RLS — not this
 * code — is the real boundary.
 */

/** Academies this account owns. Empty array means: not an instructor yet. */
export async function getOwnedAcademies() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return [];

  const { data, error } = await supabase
    .from("academies")
    .select("id, name, description, created_at")
    .eq("instructor_id", user.id)
    .order("created_at", { ascending: true });

  if (error) return [];
  return data ?? [];
}

/**
 * True when the account owns at least one academy.
 * Anyone can become one by creating an academy — there is no approval step.
 */
export async function isInstructor() {
  const academies = await getOwnedAcademies();
  return academies.length > 0;
}

/** Slug when the request is on <slug>.<root domain>: the visitor is a student of that academy. */
export async function currentAcademySlug() {
  try {
    return slugFromHost(requestHost(await headers()));
  } catch {
    return null;
  }
}

/**
 * Instructor ACCOUNT: owns an academy or signed up as an instructor (the same rule
 * the dashboard home uses). Product decision: these accounts don't browse or join
 * courses as students, so Explore / My learning / enrolling are closed to them.
 */
export async function isInstructorAccount() {
  if (await currentAcademySlug()) return false;
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  if (user.user_metadata?.signup_intent === "instructor") return true;
  return isInstructor();
}

/** Courses this account is enrolled in as a student. */
export async function getEnrollments() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return [];

  const { data, error } = await supabase
    .from("enrollments")
    .select("id, course_id, status, enrolled_at")
    .eq("student_id", user.id)
    .order("enrolled_at", { ascending: false });

  if (error) return [];
  return data ?? [];
}

/** True when the account is enrolled in at least one course. */
export async function isStudent() {
  const enrollments = await getEnrollments();
  return enrollments.length > 0;
}

/**
 * Owning THIS academy — the check that actually guards instructor actions.
 * Always scope to the specific academy; never to a global "is instructor" flag,
 * or an instructor of academy A could act on academy B.
 */
export async function ownsAcademy(academyId) {
  if (!academyId) return false;
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return false;

  const { data, error } = await supabase
    .from("academies")
    .select("id")
    .eq("id", academyId)
    .eq("instructor_id", user.id)
    .maybeSingle();

  if (error) return false;
  return Boolean(data);
}

/**
 * Where to send someone after sign-in.
 *
 * Deliberately not a "role": it is a default landing preference. Owning an
 * academy means the teaching workspace is the more useful default, but the
 * learning side stays reachable for the same account.
 */
export async function resolveHomeDestination() {
  const academies = await getOwnedAcademies();
  if (academies.length > 0) return { destination: "/teach", academies };
  return { destination: "/learn", academies: [] };
}

/* ------------------------------------------- FR03 create / FR04 update academy */

/*
 * One academy per instructor (unique instructor_id). Every mutator returns
 * { ok: true, ... } or { ok: false, reason }. The `instructor_id` filters are
 * belt-and-braces; RLS ("instructors manage their own academies") is the gate.
 *
 * branding jsonb = { primary_color: "#rrggbb", logo_path: "<academyId>/<file>",
 * cover_path: "<academyId>/<file>" }. The logo and cover banner live in the
 * public "academy-branding" bucket; we store paths, never URLs, so the
 * bucket/domain can change without rewriting rows.
 */

const BRANDING_BUCKET = "academy-branding";
/** Same cap as the explore catalog; one page is plenty for an academy. */
const PUBLIC_COURSES_LIMIT = 60;
const ACADEMY_COLUMNS =
  "id, name, description, url_slug, branding, visibility, maintenance_mode, created_at";
// Settings-page only: never selected for the public academy lookup.
const SETTINGS_COLUMNS =
  "tagline, contact_email, contact_phone, support_url, " +
  "social_twitter, social_linkedin, social_instagram, social_youtube, privacy_policy, terms_of_service";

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
  // 23505 = unique violation: tell a taken URL apart from a second academy.
  if (error.code === "23505") {
    const text = `${error.message ?? ""} ${error.details ?? ""}`;
    if (text.includes("url_slug")) return { ok: false, reason: "slug_taken" };
    if (text.includes("instructor_id"))
      return { ok: false, reason: "already_exists" };
  }
  // 42501 = RLS rejected the row; 23514 = CHECK constraint; 22P02 = bad input
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "23514" || error.code === "22P02")
    return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unknown" };
}

/** Drops null keys; an empty branding object is stored as null. */
function cleanBranding(branding) {
  const out = Object.fromEntries(
    Object.entries(branding).filter(([, v]) => v != null),
  );
  return Object.keys(out).length ? out : null;
}

function publicUrl(supabase, path) {
  return path
    ? supabase.storage.from(BRANDING_BUCKET).getPublicUrl(path).data.publicUrl
    : null;
}

/** The caller's academy row (id + branding), or null when it is not theirs. */
async function ownBranding(s, academyId) {
  const { data, error } = await s.supabase
    .from("academies")
    .select("id, branding")
    .eq("id", academyId)
    .eq("instructor_id", s.user.id)
    .maybeSingle();
  if (error) return { error };
  if (!data) return { row: null };
  return { row: { id: data.id, branding: data.branding ?? {} } };
}

/** The caller's academy for the settings page, or null if they have none yet. */
export async function getOwnAcademy() {
  const s = await session();
  if (!s) return null;
  const { data, error } = await s.supabase
    .from("academies")
    .select(`${ACADEMY_COLUMNS}, ${SETTINGS_COLUMNS}`)
    .eq("instructor_id", s.user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;

  const branding = data.branding ?? {};
  const logoPath = branding.logo_path ?? null;
  const coverPath = branding.cover_path ?? null;
  return {
    id: data.id,
    name: data.name,
    description: data.description ?? "",
    slug: data.url_slug ?? "",
    primaryColor: branding.primary_color ?? null,
    logoPath,
    logoUrl: publicUrl(s.supabase, logoPath),
    coverPath,
    coverUrl: publicUrl(s.supabase, coverPath),
    visible: Boolean(data.visibility),
    maintenance: Boolean(data.maintenance_mode),
    createdAt: data.created_at,
    tagline: data.tagline ?? "",
    contactEmail: data.contact_email ?? "",
    contactPhone: data.contact_phone ?? "",
    supportUrl: data.support_url ?? "",
    socialTwitter: data.social_twitter ?? "",
    socialLinkedin: data.social_linkedin ?? "",
    socialInstagram: data.social_instagram ?? "",
    socialYoutube: data.social_youtube ?? "",
    privacyPolicy: data.privacy_policy ?? "",
    termsOfService: data.terms_of_service ?? "",
  };
}

/** FR03. The owner is always the session user, never a value from the caller. */
export async function createAcademy({
  name,
  description,
  slug,
  primaryColor,
  visible,
  maintenance,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("academies")
    .insert({
      instructor_id: s.user.id,
      name,
      description,
      url_slug: slug,
      branding: cleanBranding({ primary_color: primaryColor }),
      visibility: visible,
      maintenance_mode: maintenance,
    })
    .select("id")
    .single();
  if (error) return failure(error);
  return { ok: true, id: data.id };
}

/** FR04. Keeps the current logo and cover; those change through set/remove below. */
export async function updateAcademy({
  academyId,
  name,
  description,
  slug,
  primaryColor,
  visible,
  maintenance,
  tagline,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { row, error: readError } = await ownBranding(s, academyId);
  if (readError) return failure(readError);
  if (!row) return { ok: false, reason: "not_found" };

  const { data, error } = await s.supabase
    .from("academies")
    .update({
      name,
      description,
      url_slug: slug,
      branding: cleanBranding({ ...row.branding, primary_color: primaryColor }),
      visibility: visible,
      maintenance_mode: maintenance,
      // Only the Settings > General form sends these; the Academy page leaves them alone.
      ...(tagline !== undefined && { tagline }),
    })
    .eq("id", academyId)
    .eq("instructor_id", s.user.id)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

/**
 * Points the academy's logo_path / cover_path at an image the browser already
 * uploaded (Storage RLS only lets the owner write into `<academyId>/`), then
 * deletes the previous file. The old file is removed only after the row is
 * updated, so a failure never leaves the academy pointing at a missing image.
 */
async function setBrandingImage(academyId, key, path) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!isLogoPathInAcademy(path, academyId))
    return { ok: false, reason: "invalid" };
  const { row, error: readError } = await ownBranding(s, academyId);
  if (readError) return failure(readError);
  if (!row) return { ok: false, reason: "not_found" };

  const { data, error } = await s.supabase
    .from("academies")
    .update({ branding: cleanBranding({ ...row.branding, [key]: path }) })
    .eq("id", academyId)
    .eq("instructor_id", s.user.id)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };

  const old = row.branding[key];
  if (old && old !== path)
    await s.supabase.storage.from(BRANDING_BUCKET).remove([old]);
  return { ok: true };
}

async function removeBrandingImage(academyId, key) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { row, error: readError } = await ownBranding(s, academyId);
  if (readError) return failure(readError);
  if (!row) return { ok: false, reason: "not_found" };
  const old = row.branding[key];
  if (!old) return { ok: true };

  const { data, error } = await s.supabase
    .from("academies")
    .update({ branding: cleanBranding({ ...row.branding, [key]: null }) })
    .eq("id", academyId)
    .eq("instructor_id", s.user.id)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };

  await s.supabase.storage.from(BRANDING_BUCKET).remove([old]);
  return { ok: true };
}

export const setAcademyLogo = (academyId, path) =>
  setBrandingImage(academyId, "logo_path", path);
export const removeAcademyLogo = (academyId) =>
  removeBrandingImage(academyId, "logo_path");
export const setAcademyCover = (academyId, path) =>
  setBrandingImage(academyId, "cover_path", path);
export const removeAcademyCover = (academyId) =>
  removeBrandingImage(academyId, "cover_path");

/** Removes a logo or cover the browser uploaded but that could not be recorded. Best effort. */
export async function discardLogoUpload(academyId, path) {
  const s = await session();
  if (!s || !isLogoPathInAcademy(path, academyId)) return;
  await s.supabase.storage.from(BRANDING_BUCKET).remove([path]);
}

/**
 * The public academy page (/a/[slug]). Works signed out: RLS shows a visible
 * academy and its published courses to anyone, and a hidden one only to its
 * owner, who gets a preview. null = 404.
 */
export async function getPublicAcademy(slug) {
  if (!isPublicSlug(slug)) return null;
  const supabase = await createServerSupabase();
  const [{ data: academy, error }, { data: auth }] = await Promise.all([
    supabase
      .from("academies")
      .select(`${ACADEMY_COLUMNS}, instructor_id`)
      .eq("url_slug", slug)
      .maybeSingle(),
    supabase.auth.getUser(),
  ]);
  if (error || !academy) return null;

  const isOwner = Boolean(auth?.user) && academy.instructor_id === auth.user.id;
  const mode = publicPageMode({
    visible: Boolean(academy.visibility),
    isOwner,
  });
  if (!mode) return null;

  // The owner can also read their drafts under RLS, so filter to published explicitly.
  const { data: courses } = await supabase
    .from("courses")
    .select("id, title, description, category, price")
    .eq("academy_id", academy.id)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(PUBLIC_COURSES_LIMIT);

  return {
    id: academy.id,
    mode,
    name: academy.name,
    description: academy.description ?? "",
    primaryColor: academy.branding?.primary_color ?? null,
    logoUrl: publicUrl(supabase, academy.branding?.logo_path),
    coverUrl: publicUrl(supabase, academy.branding?.cover_path),
    maintenance: Boolean(academy.maintenance_mode),
    courses: (courses ?? []).map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description ?? "",
      category: c.category ?? "",
      price: Number(c.price),
    })),
  };
}

/** Updates plain columns of the caller's own academy. Columns come from our own code, never the client. */
async function patchOwnAcademy(academyId, patch) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("academies")
    .update(patch)
    .eq("id", academyId)
    .eq("instructor_id", s.user.id)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true };
}

export function updateAcademyContact(v) {
  return patchOwnAcademy(v.academyId, {
    contact_email: v.contactEmail,
    contact_phone: v.contactPhone,
    support_url: v.supportUrl,
    social_twitter: v.socialTwitter,
    social_linkedin: v.socialLinkedin,
    social_instagram: v.socialInstagram,
    social_youtube: v.socialYoutube,
  });
}

export function updateAcademyPolicies(v) {
  return patchOwnAcademy(v.academyId, {
    privacy_policy: v.privacyPolicy,
    terms_of_service: v.termsOfService,
  });
}

export function setAcademyMaintenance(academyId, maintenance) {
  return patchOwnAcademy(academyId, { maintenance_mode: Boolean(maintenance) });
}

/** Course and student counts for the Academy page header. */
export async function getAcademyStats() {
  const s = await session();
  if (!s) return { courses: 0, published: 0, students: 0 };
  const { data, error } = await s.supabase
    .from("courses")
    .select("status, enrollments(student_id)")
    .eq("instructor_id", s.user.id);
  if (error) return { courses: 0, published: 0, students: 0 };
  const students = new Set();
  for (const c of data ?? [])
    for (const e of c.enrollments ?? []) students.add(e.student_id);
  return {
    courses: data?.length ?? 0,
    published: (data ?? []).filter((c) => c.status === "published").length,
    students: students.size,
  };
}

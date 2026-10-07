import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { isLogoPathInAcademy } from "@/lib/academies/validation";

/**
 * Data access for certificates, INSTRUCTOR side (FR41 criteria, FR42
 * customize, FR43 revoke).
 *
 * Runs under the caller's session (RLS: the course owner manages the template
 * and reads the course's certificates). Instructors never create or edit a
 * certificate: the database issues them when a student meets the criteria,
 * and set_certificate_status() is the only way to revoke / restore.
 *
 * Every mutator returns { ok: true, ... } or { ok: false, reason }.
 */

const BRANDING_BUCKET = "academy-branding";

async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

export function certificateFailure(error) {
  if (!error) return { ok: false, reason: "unknown" };
  if (error.code === "42501") return { ok: false, reason: "forbidden" };
  if (error.code === "P0002") return { ok: false, reason: "not_found" };
  if (error.code === "23514" || error.code === "22P02")
    return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unknown" };
}

function publicUrl(supabase, path) {
  return path
    ? supabase.storage.from(BRANDING_BUCKET).getPublicUrl(path).data.publicUrl
    : null;
}

/** The caller's course (with its academy id) and certificate template, or null. */
async function ownCourse(s, courseId) {
  const { data, error } = await s.supabase
    .from("courses")
    .select(
      "id, academy_id, certificate_templates(id, instructor_name, signature_image, min_quiz_score, require_material_completion, require_survey_submission)",
    )
    .eq("id", courseId)
    .eq("instructor_id", s.user.id)
    .maybeSingle();
  if (error || !data) return null;
  const t = Array.isArray(data.certificate_templates)
    ? data.certificate_templates[0]
    : data.certificate_templates;
  return { id: data.id, academyId: data.academy_id, template: t ?? null };
}

/**
 * Settings + issued certificates for the Certificate tab.
 * null = not your course. template = null when certificates are off.
 */
export async function getCertificateSettings(courseId) {
  const s = await session();
  if (!s) return null;
  const course = await ownCourse(s, courseId);
  if (!course) return null;

  const { data: issued } = await s.supabase
    .from("certificates")
    .select("id, student_name, issue_date, status, unique_identifier")
    .eq("course_id", courseId)
    .order("issue_date", { ascending: false });

  const t = course.template;
  return {
    courseId: course.id,
    academyId: course.academyId,
    template: t
      ? {
          instructorName: t.instructor_name ?? "",
          minQuizScore:
            t.min_quiz_score == null
              ? null
              : Math.round(Number(t.min_quiz_score)),
          requireMaterials: Boolean(t.require_material_completion),
          requireSurvey: Boolean(t.require_survey_submission),
          signaturePath: t.signature_image ?? null,
          signatureUrl: publicUrl(s.supabase, t.signature_image),
        }
      : null,
    issued: (issued ?? []).map((c) => ({
      id: c.id,
      studentName: c.student_name,
      issueDate: c.issue_date,
      status: c.status,
      code: c.unique_identifier,
    })),
  };
}

/** Turns certificates on (or updates the criteria). */
export async function saveCertificateSettings({
  courseId,
  requireMaterials,
  requireSurvey,
  minQuizScore,
  instructorName,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const course = await ownCourse(s, courseId);
  if (!course) return { ok: false, reason: "not_found" };

  const { error } = await s.supabase.from("certificate_templates").upsert(
    {
      course_id: courseId,
      require_material_completion: requireMaterials,
      require_survey_submission: requireSurvey,
      min_quiz_score: minQuizScore,
      instructor_name: instructorName,
    },
    { onConflict: "course_id" },
  );
  if (error) return certificateFailure(error);
  return { ok: true };
}

/** Turns certificates off. Certificates already issued stay valid. */
export async function disableCertificates(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const course = await ownCourse(s, courseId);
  if (!course) return { ok: false, reason: "not_found" };
  if (!course.template) return { ok: true };

  const { error } = await s.supabase
    .from("certificate_templates")
    .delete()
    .eq("course_id", courseId);
  if (error) return certificateFailure(error);
  if (course.template.signature_image)
    await s.supabase.storage
      .from(BRANDING_BUCKET)
      .remove([course.template.signature_image]);
  return { ok: true };
}

/**
 * Records a signature image the browser already uploaded into the academy's
 * branding folder, then deletes the previous one.
 */
export async function setSignature(courseId, path) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const course = await ownCourse(s, courseId);
  if (!course || !course.template) return { ok: false, reason: "not_found" };
  if (!isLogoPathInAcademy(path, course.academyId))
    return { ok: false, reason: "invalid" };

  const { error } = await s.supabase
    .from("certificate_templates")
    .update({ signature_image: path })
    .eq("course_id", courseId);
  if (error) return certificateFailure(error);

  const old = course.template.signature_image;
  if (old && old !== path)
    await s.supabase.storage.from(BRANDING_BUCKET).remove([old]);
  return { ok: true };
}

export async function removeSignature(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const course = await ownCourse(s, courseId);
  if (!course || !course.template) return { ok: false, reason: "not_found" };
  const old = course.template.signature_image;
  if (!old) return { ok: true };

  const { error } = await s.supabase
    .from("certificate_templates")
    .update({ signature_image: null })
    .eq("course_id", courseId);
  if (error) return certificateFailure(error);
  await s.supabase.storage.from(BRANDING_BUCKET).remove([old]);
  return { ok: true };
}

/** Removes an uploaded signature that could not be recorded. Best effort. */
export async function discardSignatureUpload(courseId, path) {
  const s = await session();
  if (!s) return;
  const course = await ownCourse(s, courseId);
  if (!course || !isLogoPathInAcademy(path, course.academyId)) return;
  await s.supabase.storage.from(BRANDING_BUCKET).remove([path]);
}

/** Revoke or restore one certificate of the caller's course. */
export async function setCertificateStatus(certificateId, status) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { error } = await s.supabase.rpc("set_certificate_status", {
    p_certificate_id: certificateId,
    p_status: status,
  });
  if (error) return certificateFailure(error);
  return { ok: true };
}

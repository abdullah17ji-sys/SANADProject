import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { CODE_PATTERN } from "@/lib/certificates/validation";

/**
 * Data access for certificates, STUDENT + PUBLIC side (FR59 view, FR60
 * download, FR84 issue, FR85 verify).
 *
 *   - course_certificate_for_student(): the caller's criteria checklist; issues
 *     the certificate when every criterion is met (the database decides)
 *   - certificates: students read only their own rows (RLS)
 *   - verify_certificate(): public, works signed out, returns only what the
 *     certificate shows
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

function toScore(value) {
  if (value == null || value === "") return null;
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? n : null;
}

/** RPC payload -> UI shape (exported for tests). */
export function mapCourseCertificate(data) {
  if (!data?.enabled)
    return { enabled: false, criteria: null, certificate: null };
  const c = data.criteria ?? {};
  return {
    enabled: true,
    criteria: {
      eligible: Boolean(c.eligible),
      materials: {
        required: Boolean(c.materials?.required),
        met: Boolean(c.materials?.met),
      },
      quizzes: {
        minScore: toScore(c.quizzes?.min_score),
        met: Boolean(c.quizzes?.met),
        items: (Array.isArray(c.quizzes?.items) ? c.quizzes.items : []).map(
          (q) => ({ title: q.title ?? "", bestScore: toScore(q.best_score) }),
        ),
      },
      survey: {
        required: Boolean(c.survey?.required),
        exists: Boolean(c.survey?.exists),
        met: Boolean(c.survey?.met),
      },
    },
    certificate: data.certificate
      ? {
          code: data.certificate.code,
          issueDate: data.certificate.issue_date,
          status: data.certificate.status,
        }
      : null,
  };
}

/**
 * The caller's certificate status for a course they're enrolled in, issuing
 * the certificate when every criterion is met. null on error / not enrolled.
 */
export async function getCourseCertificate(courseId) {
  const s = await session();
  if (!s) return null;
  const { data, error } = await s.supabase.rpc(
    "course_certificate_for_student",
    { p_course_id: courseId },
  );
  if (error) return null;
  return mapCourseCertificate(data);
}

/** Every certificate the caller earned, newest first (FR59). */
export async function listMyCertificates() {
  const s = await session();
  if (!s) return [];
  const { data, error } = await s.supabase
    .from("certificates")
    .select(
      "id, course_id, course_title, academy_name, issue_date, status, unique_identifier",
    )
    .eq("student_id", s.user.id)
    .order("issue_date", { ascending: false });
  if (error) return [];
  return (data ?? []).map((c) => ({
    id: c.id,
    courseId: c.course_id,
    courseTitle: c.course_title,
    academyName: c.academy_name,
    issueDate: c.issue_date,
    status: c.status,
    code: c.unique_identifier,
  }));
}

/** Public verification by code. null = no such certificate (or a malformed code). */
export async function verifyCertificate(code) {
  if (typeof code !== "string" || !CODE_PATTERN.test(code)) return null;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("verify_certificate", {
    p_code: code,
  });
  if (error || !data) return null;
  const url = (path) =>
    path
      ? supabase.storage.from(BRANDING_BUCKET).getPublicUrl(path).data.publicUrl
      : null;
  return {
    code: data.code,
    studentName: data.student_name ?? "",
    courseTitle: data.course_title ?? "",
    academyName: data.academy_name ?? "",
    instructorName: data.instructor_name ?? "",
    issueDate: data.issue_date,
    status: data.status,
    logoUrl: url(data.academy_logo_path),
    signatureUrl: url(data.signature_path),
  };
}

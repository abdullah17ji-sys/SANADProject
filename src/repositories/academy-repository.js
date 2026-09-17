import { createClient as createServerSupabase } from "@/lib/supabase/server";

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

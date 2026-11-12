import { createClient as createServerSupabase } from "@/lib/supabase/server";

/**
 * Header features: notifications (bell) and search. Everything runs under the
 * CALLER'S session, so RLS is the real boundary; the explicit filters keep the
 * results scoped to the caller's own data.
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

/* -------------------------------------------------------------- notifications */

// Instructor kinds stay out of the bell when the account is in student context.
const KINDS = {
  instructor: ["enrollment", "completion"],
  // FR65: live session notices go to enrolled students.
  student: [
    "certificate",
    "live_scheduled",
    "live_rescheduled",
    "live_cancelled",
    "live_started",
  ],
};

const kindsFor = (instructor) => KINDS[instructor ? "instructor" : "student"];

export async function listNotifications({ instructor = false } = {}) {
  const s = await session();
  if (!s) return { items: [], unread: 0 };
  const { data, error } = await s.supabase
    .from("notifications")
    .select("id, kind, data, action_url, read_at, created_at")
    .eq("user_id", s.user.id)
    .in("kind", kindsFor(instructor))
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) return { items: [], unread: 0 };
  const items = (data ?? []).map((n) => ({
    id: n.id,
    kind: n.kind,
    data: n.data ?? {},
    url: n.action_url,
    read: Boolean(n.read_at),
    createdAt: n.created_at,
  }));
  return { items, unread: items.filter((n) => !n.read).length };
}

export async function markNotificationRead(id) {
  const s = await session();
  if (!s) return { ok: false };
  const { error } = await s.supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", s.user.id)
    .is("read_at", null);
  return { ok: !error };
}

export async function markAllNotificationsRead({ instructor = false } = {}) {
  const s = await session();
  if (!s) return { ok: false };
  const { error } = await s.supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", s.user.id)
    .in("kind", kindsFor(instructor))
    .is("read_at", null);
  return { ok: !error };
}

export async function deleteNotification(id) {
  const s = await session();
  if (!s) return { ok: false };
  const { error } = await s.supabase
    .from("notifications")
    .delete()
    .eq("id", id)
    .eq("user_id", s.user.id);
  return { ok: !error };
}

/* -------------------------------------------------------------------- search */

const LIMIT = 5;

/** Makes user text safe inside an ILIKE pattern. */
function likePattern(q) {
  return `%${q.replace(/[\\%_]/g, "\\$&")}%`;
}

/**
 * Instructors search their own courses, materials and students; students search
 * the courses they joined. Returns { courses, materials, students } (arrays).
 */
export async function searchWorkspace(rawQuery, { instructor }) {
  const empty = { courses: [], materials: [], students: [] };
  const q = typeof rawQuery === "string" ? rawQuery.trim().slice(0, 60) : "";
  if (q.length < 2) return empty;
  const s = await session();
  if (!s) return empty;
  const pattern = likePattern(q);

  if (!instructor) {
    const { data } = await s.supabase
      .from("enrollments")
      .select("course_id, courses!inner(title)")
      .eq("student_id", s.user.id)
      .ilike("courses.title", pattern)
      .limit(LIMIT);
    return {
      ...empty,
      courses: (data ?? []).map((e) => ({
        id: e.course_id,
        title: e.courses.title,
        href: `/dashboard/explore/${e.course_id}`,
      })),
    };
  }

  const [courses, materials, students] = await Promise.all([
    s.supabase
      .from("courses")
      .select("id, title")
      .eq("instructor_id", s.user.id)
      .ilike("title", pattern)
      .limit(LIMIT),
    s.supabase
      .from("course_materials")
      .select("id, title, course_id, courses!inner(title, instructor_id)")
      .eq("courses.instructor_id", s.user.id)
      .ilike("title", pattern)
      .limit(LIMIT),
    s.supabase
      .from("enrollments")
      .select("student_id, profiles!inner(name), courses!inner(instructor_id)")
      .eq("courses.instructor_id", s.user.id)
      .ilike("profiles.name", pattern)
      .limit(20),
  ]);

  const seen = new Set();
  const people = [];
  for (const e of students.data ?? []) {
    if (seen.has(e.student_id)) continue;
    seen.add(e.student_id);
    people.push({
      id: e.student_id,
      title: e.profiles.name,
      href: `/dashboard/students/${e.student_id}`,
    });
    if (people.length === LIMIT) break;
  }

  return {
    courses: (courses.data ?? []).map((c) => ({
      id: c.id,
      title: c.title,
      href: `/dashboard/courses/${c.id}`,
    })),
    materials: (materials.data ?? []).map((m) => ({
      id: m.id,
      title: m.title,
      subtitle: m.courses.title,
      href: `/dashboard/courses/${m.course_id}/materials`,
    })),
    students: people,
  };
}

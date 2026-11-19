import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { onAcademySite } from "@/lib/academies/host-context";

/**
 * Data access for live sessions (FR29 – FR36, FR57, FR64 – FR66).
 *
 * Reads and the instructor's own edits run under the CALLER'S session (RLS: the instructor
 * manages their sessions; enrolled students read them). Attendance, status changes and
 * notifications are written by the server with the
 * service role, only after the service has authorized the caller.
 *
 * Every function returns { ok: true, ... } or { ok: false, reason }.
 */

const SESSION_COLUMNS =
  "id, course_id, instructor_id, title, description, scheduled_date, duration_minutes, status, " +
  "room_name, started_at, ended_at, cancelled_at, students_can_talk, students_can_video, " +
  "students_can_share, updated_at, recording_status, recording_egress_id, recording_path, " +
  "published_material_id";

async function session() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

export function toSession(r) {
  return {
    id: r.id,
    courseId: r.course_id,
    instructorId: r.instructor_id,
    title: r.title,
    description: r.description ?? "",
    scheduledDate: r.scheduled_date,
    durationMinutes: r.duration_minutes,
    status: r.status,
    roomName: r.room_name,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    allow: {
      talk: r.students_can_talk ?? true,
      video: r.students_can_video ?? true,
      share: r.students_can_share ?? false,
    },
    // FR35 / FR66
    recording: {
      status: r.recording_status ?? "none",
      egressId: r.recording_egress_id ?? null,
      path: r.recording_path ?? null,
      materialId: r.published_material_id ?? null,
    },
    updatedAt: r.updated_at,
  };
}

/* ------------------------------------------------ FR35 / FR66 recordings */

/**
 * Changes the recording state, only while it is one of `from` (when given), so concurrent
 * calls can't undo each other. `updated` says whether this call made the change.
 * The service checked the caller is the host.
 */
export async function setRecording(
  sessionId,
  { status, egressId, path },
  { from } = {},
) {
  const admin = createAdminClient();
  const patch = {};
  if (status !== undefined) patch.recording_status = status;
  if (egressId !== undefined) patch.recording_egress_id = egressId;
  if (path !== undefined) patch.recording_path = path;
  let query = admin.from("live_sessions").update(patch).eq("id", sessionId);
  if (from) query = query.in("recording_status", from);
  const { data, error } = await query.select("id");
  if (error) return { ok: false, reason: "unknown" };
  return { ok: true, updated: Boolean(data?.length) };
}

/** The session a recording belongs to (webhooks know only the recording id). */
export async function getSessionByRecording(egressId) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("live_sessions")
    .select(SESSION_COLUMNS)
    .eq("recording_egress_id", egressId)
    .maybeSingle();
  if (error) return { ok: false, reason: "unknown" };
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, session: toSession(data) };
}

/**
 * FR66: adds the finished recording to the course as a video material, once, in one
 * transaction (publish_live_recording). materialId is null when it was already published.
 */
export async function publishRecording({ sessionId, sizeBytes }) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("publish_live_recording", {
    p_session_id: sessionId,
    p_size_bytes: sizeBytes ?? null,
  });
  if (error) return { ok: false, reason: "unknown" };
  return { ok: true, materialId: data ?? null };
}

/** The caller, and their relation to a course (owner / enrolled), under RLS. */
export async function getCourseRole(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const [{ data: course }, { data: enrollment }, { data: profile }] =
    await Promise.all([
      s.supabase
        .from("courses")
        .select("id, title, status, instructor_id, academy_id")
        .eq("id", courseId)
        .maybeSingle(),
      s.supabase
        .from("enrollments")
        .select("id")
        .eq("course_id", courseId)
        .eq("student_id", s.user.id)
        .maybeSingle(),
      s.supabase
        .from("profiles")
        .select("name")
        .eq("id", s.user.id)
        .maybeSingle(),
    ]);
  if (!course) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    user: { id: s.user.id, name: profile?.name || s.user.email || "" },
    course: {
      id: course.id,
      title: course.title,
      status: course.status,
      academyId: course.academy_id,
    },
    // Sessions are hosted from SANAD; on an academy site the owner joins as a student.
    isOwner: course.instructor_id === s.user.id && !(await onAcademySite()),
    isEnrolled: Boolean(enrollment),
  };
}

/** Sessions of a course, soonest first (RLS: owner or enrolled student). */
export async function listCourseSessions(courseId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("live_sessions")
    .select(SESSION_COLUMNS)
    .eq("course_id", courseId)
    .order("scheduled_date", { ascending: true });
  if (error) return { ok: false, reason: "unknown" };
  return { ok: true, sessions: (data ?? []).map(toSession) };
}

/** One session the caller can see (owner or enrolled), or not_found. */
export async function getSession(sessionId) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("live_sessions")
    .select(SESSION_COLUMNS)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return { ok: false, reason: "unknown" };
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, session: toSession(data) };
}

/** FR29. The service checked that the caller owns the course. */
export async function createSession({
  id,
  courseId,
  title,
  description,
  startsAt,
  durationMinutes,
  roomName,
}) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const { data, error } = await s.supabase
    .from("live_sessions")
    .insert({
      id,
      course_id: courseId,
      instructor_id: s.user.id,
      title,
      description,
      scheduled_date: startsAt,
      duration_minutes: durationMinutes,
      room_name: roomName,
    })
    .select(SESSION_COLUMNS)
    .single();
  if (error) return { ok: false, reason: "unknown" };
  return { ok: true, session: toSession(data) };
}

/** FR30 / FR31: the instructor's own row only (RLS + instructor_id filter). */
export async function updateSession(sessionId, patch) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  const row = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.startsAt !== undefined) row.scheduled_date = patch.startsAt;
  if (patch.durationMinutes !== undefined)
    row.duration_minutes = patch.durationMinutes;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.status === "cancelled") row.cancelled_at = new Date().toISOString();
  const { data, error } = await s.supabase
    .from("live_sessions")
    .update(row)
    .eq("id", sessionId)
    .eq("instructor_id", s.user.id)
    .select(SESSION_COLUMNS);
  if (error) return { ok: false, reason: "unknown" };
  if (!data?.length) return { ok: false, reason: "not_found" };
  return { ok: true, session: toSession(data[0]) };
}

/* ----------------------------------------------------- server-side (service role) */

/** Status changes driven by the host's buttons or LiveKit events. */
export async function setSessionState(sessionId, patch) {
  const admin = createAdminClient();
  const { error } = await admin
    .from("live_sessions")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", sessionId);
  return error ? { ok: false, reason: "unknown" } : { ok: true };
}

/** NFR13: sessions live right now in the academy, and the academy's limit. */
export async function liveCapacity(academyId) {
  const admin = createAdminClient();
  const [{ data: academy }, { count }] = await Promise.all([
    admin
      .from("academies")
      .select("max_live_sessions")
      .eq("id", academyId)
      .maybeSingle(),
    admin
      .from("live_sessions")
      .select("id, courses!inner(academy_id)", { count: "exact", head: true })
      .eq("status", "live")
      .eq("courses.academy_id", academyId),
  ]);
  return { limit: academy?.max_live_sessions ?? 2, live: count ?? 0 };
}

/** FR64: a join (one row per connection). */
export async function recordJoin({
  sessionId,
  participantId,
  role,
  at = new Date(),
}) {
  const admin = createAdminClient();
  // A participant has at most one open row: a reconnect closes the previous one first.
  await admin
    .from("session_attendance")
    .update({ leave_time: at.toISOString() })
    .eq("session_id", sessionId)
    .eq("participant_id", participantId)
    .is("leave_time", null);
  const { error } = await admin.from("session_attendance").insert({
    session_id: sessionId,
    participant_id: participantId,
    role,
    join_time: at.toISOString(),
  });
  return error ? { ok: false, reason: "unknown" } : { ok: true };
}

/** FR64: a leave. Without a participant id, closes everyone (session ended). */
export async function recordLeave({
  sessionId,
  participantId = null,
  at = new Date(),
}) {
  const admin = createAdminClient();
  let query = admin
    .from("session_attendance")
    .update({ leave_time: at.toISOString() })
    .eq("session_id", sessionId)
    .is("leave_time", null);
  if (participantId) query = query.eq("participant_id", participantId);
  const { error } = await query;
  return error ? { ok: false, reason: "unknown" } : { ok: true };
}

/** Attendance rows of one session, or of every session of a course (owner only, RLS). */
export async function listAttendance({ sessionIds }) {
  const s = await session();
  if (!s) return { ok: false, reason: "unauthenticated" };
  if (!sessionIds.length) return { ok: true, rows: [] };
  const { data, error } = await s.supabase
    .from("session_attendance")
    .select("session_id, participant_id, role, join_time, leave_time")
    .in("session_id", sessionIds)
    .order("join_time", { ascending: true });
  if (error) return { ok: false, reason: "unknown" };
  return {
    ok: true,
    rows: (data ?? []).map((r) => ({
      sessionId: r.session_id,
      participantId: r.participant_id,
      role: r.role,
      joinTime: r.join_time,
      leaveTime: r.leave_time,
    })),
  };
}

/** Enrolled students with names (owner only). */
export async function listEnrolledStudents(courseId) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("enrollments")
    .select("student_id, profiles(name)")
    .eq("course_id", courseId);
  if (error) return { ok: false, reason: "unknown" };
  return {
    ok: true,
    students: (data ?? []).map((e) => ({
      id: e.student_id,
      name: e.profiles?.name ?? "",
    })),
  };
}

/** FR65: one notification per enrolled student. */
export async function notifyStudents({ courseId, kind, data, actionUrl }) {
  const admin = createAdminClient();
  const { data: enrolled, error } = await admin
    .from("enrollments")
    .select("student_id")
    .eq("course_id", courseId);
  if (error) return { ok: false, reason: "unknown" };
  if (!enrolled?.length) return { ok: true, sent: 0 };
  const { error: insertError } = await admin.from("notifications").insert(
    enrolled.map((e) => ({
      user_id: e.student_id,
      kind,
      data,
      action_url: actionUrl,
    })),
  );
  return insertError
    ? { ok: false, reason: "unknown" }
    : { ok: true, sent: enrolled.length };
}

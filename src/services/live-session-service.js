import { randomUUID } from "node:crypto";
import {
  getLiveProvider,
  isLiveConfigured,
  LiveNotConfiguredError,
} from "@/lib/live/provider";
import {
  ATTENDED_PERCENT,
  attendanceByParticipant,
  roomNameFor,
  sessionPhase,
} from "@/lib/live/sessions";
import {
  createSession,
  getCourseRole,
  getSession,
  listAttendance,
  listCourseSessions,
  listEnrolledStudents,
  liveCapacity,
  notifyStudents,
  recordJoin,
  recordLeave,
  setSessionState,
  updateSession,
} from "@/repositories/live-session-repository";

/**
 * Live session service (FR29 – FR34, FR36, FR44, FR45, FR57, FR64, FR65; NFR08 – NFR10, NFR13).
 * Sessions are not recorded (no storage bucket is used).
 *
 * Video, audio, screen share and chat run in LiveKit Cloud (behind lib/live/provider.js,
 * NFR14). This service decides who may do what: the course owner hosts, enrolled students
 * join while the session is live, and every LiveKit token is room-scoped and time-limited.
 */

export const defaultDeps = {
  getCourseRole,
  getSession,
  listCourseSessions,
  createSession,
  updateSession,
  setSessionState,
  liveCapacity,
  recordJoin,
  recordLeave,
  listAttendance,
  listEnrolledStudents,
  notifyStudents,
  provider: () => getLiveProvider(),
  isConfigured: () => isLiveConfigured(),
  newId: () => randomUUID(),
  now: () => Date.now(),
};

const studentUrl = (courseId) => `/dashboard/learning/${courseId}/live`;

function withPhase(session, now) {
  return { ...session, phase: sessionPhase(session, now) };
}

async function ownerOf(courseId, deps) {
  const role = await deps.getCourseRole(courseId);
  if (!role.ok) return role;
  if (!role.isOwner) return { ok: false, reason: "forbidden" };
  return role;
}

/** Loads a session and the caller's role in its course. */
async function sessionAccess(sessionId, deps) {
  const found = await deps.getSession(sessionId);
  if (!found.ok) return found;
  const role = await deps.getCourseRole(found.session.courseId);
  if (!role.ok) return role;
  return { ok: true, session: found.session, role };
}

async function notify(deps, session, kind, courseTitle) {
  try {
    await deps.notifyStudents({
      courseId: session.courseId,
      kind,
      data: {
        course: courseTitle,
        title: session.title,
        startsAt: session.scheduledDate,
      },
      actionUrl: studentUrl(session.courseId),
    });
  } catch (error) {
    // A notification problem never blocks the change itself.
    console.error("[live] notify failed:", error?.message);
  }
}

/* ------------------------------------------------------------------ listing */

/** Sessions of a course with their phase, for the owner or an enrolled student. */
export async function listSessions(courseId, deps = defaultDeps) {
  const role = await deps.getCourseRole(courseId);
  if (!role.ok) return role;
  if (!role.isOwner && !role.isEnrolled)
    return { ok: false, reason: "forbidden" };
  const list = await deps.listCourseSessions(courseId);
  if (!list.ok) return list;
  const now = deps.now();
  let sessions = list.sessions.map((s) => withPhase(s, now));
  // Students don't see cancelled sessions that already passed, nor where an unpublished
  // recording is stored.
  if (!role.isOwner)
    sessions = sessions
      .filter(
        (s) => s.phase !== "cancelled" || Date.parse(s.scheduledDate) > now,
      )
      .map((s) => ({
        ...s,
        recording: {
          status: s.recording?.status ?? "none",
          materialId: s.recording?.materialId ?? null,
        },
      }));
  return {
    ok: true,
    isOwner: role.isOwner,
    configured: deps.isConfigured(),
    course: role.course,
    sessions,
  };
}

/* ------------------------------------------------------- FR29 – FR31 schedule */

export async function scheduleSession(courseId, input, deps = defaultDeps) {
  const owner = await ownerOf(courseId, deps);
  if (!owner.ok) return owner;
  if (owner.course.status === "archived")
    return { ok: false, reason: "archived" };
  if (Date.parse(input.startsAt) < deps.now() - 5 * 60_000)
    return { ok: false, reason: "past_date" };

  const id = deps.newId();
  const created = await deps.createSession({
    id,
    courseId,
    roomName: roomNameFor(id),
    ...input,
  });
  if (!created.ok) return created;
  await notify(deps, created.session, "live_scheduled", owner.course.title);
  return { ok: true, session: created.session };
}

export async function editSession(sessionId, input, deps = defaultDeps) {
  const access = await sessionAccess(sessionId, deps);
  if (!access.ok) return access;
  if (!access.role.isOwner) return { ok: false, reason: "forbidden" };
  if (access.session.status !== "scheduled")
    return { ok: false, reason: "not_editable" };
  if (Date.parse(input.startsAt) < deps.now() - 5 * 60_000)
    return { ok: false, reason: "past_date" };

  const updated = await deps.updateSession(sessionId, input);
  if (!updated.ok) return updated;
  const moved =
    Date.parse(updated.session.scheduledDate) !==
      Date.parse(access.session.scheduledDate) ||
    updated.session.durationMinutes !== access.session.durationMinutes;
  if (moved)
    await notify(
      deps,
      updated.session,
      "live_rescheduled",
      access.role.course.title,
    );
  return { ok: true, session: updated.session };
}

export async function cancelSession(sessionId, deps = defaultDeps) {
  const access = await sessionAccess(sessionId, deps);
  if (!access.ok) return access;
  if (!access.role.isOwner) return { ok: false, reason: "forbidden" };
  if (access.session.status !== "scheduled")
    return { ok: false, reason: "not_editable" };
  const updated = await deps.updateSession(sessionId, { status: "cancelled" });
  if (!updated.ok) return updated;
  await notify(
    deps,
    updated.session,
    "live_cancelled",
    access.role.course.title,
  );
  return { ok: true };
}

/* ------------------------------------------------- FR32 / FR57 join the room */

/**
 * Opens the room for the caller. The owner starts the session (FR32); an enrolled student
 * joins while it is live (FR57). Returns what the browser needs to connect.
 */
export async function joinSession(sessionId, deps = defaultDeps) {
  if (!deps.isConfigured()) return { ok: false, reason: "not_configured" };
  const access = await sessionAccess(sessionId, deps);
  if (!access.ok) return access;
  const { session, role } = access;
  const now = deps.now();
  const phase = sessionPhase(session, now);

  let host = false;
  if (role.isOwner) {
    host = true;
    if (phase === "upcoming") return { ok: false, reason: "too_early" };
    if (phase !== "live" && phase !== "open")
      return { ok: false, reason: phase };
    if (phase === "open") {
      // NFR13: limit concurrent live sessions per academy.
      const capacity = await deps.liveCapacity(role.course.academyId);
      if (capacity.live >= capacity.limit)
        return { ok: false, reason: "academy_limit" };
      await deps.setSessionState(session.id, {
        status: "live",
        started_at: new Date(now).toISOString(),
      });
      await notify(deps, session, "live_started", role.course.title);
    }
  } else if (role.isEnrolled) {
    if (role.course.status === "archived")
      return { ok: false, reason: "archived" };
    if (phase !== "live")
      return { ok: false, reason: phase === "open" ? "not_started" : phase };
  } else {
    return { ok: false, reason: "forbidden" };
  }

  let token;
  try {
    const provider = deps.provider();
    token = await provider.issueToken({
      room: session.roomName,
      identity: role.user.id,
      name: role.user.name,
      role: host ? "host" : "student",
      metadata: JSON.stringify({ role: host ? "host" : "student" }),
      // Students may only publish what the host currently allows in this room.
      allow: host ? undefined : session.allow,
    });
    await deps.recordJoin({
      sessionId: session.id,
      participantId: role.user.id,
      role: host ? "host" : "student",
      at: new Date(now),
    });
    return {
      ok: true,
      token,
      serverUrl: provider.serverUrl,
      host,
      allow: session.allow,
      session: { ...withPhase(session, now), status: "live" },
      courseTitle: role.course.title,
    };
  } catch (error) {
    if (error instanceof LiveNotConfiguredError)
      return { ok: false, reason: "not_configured" };
    console.error("[live] join failed:", error?.message);
    return { ok: false, reason: "provider_error" };
  }
}

/** FR64: the browser reports that the caller left (sent on leave / tab close). */
export async function leaveSession(sessionId, deps = defaultDeps) {
  const access = await sessionAccess(sessionId, deps);
  if (!access.ok) return access;
  return deps.recordLeave({
    sessionId,
    participantId: access.role.user.id,
    at: new Date(deps.now()),
  });
}

/* --------------------------------------------- FR32 – FR34 the host's controls */

async function hostAccess(sessionId, deps) {
  const access = await sessionAccess(sessionId, deps);
  if (!access.ok) return access;
  if (!access.role.isOwner) return { ok: false, reason: "forbidden" };
  if (access.session.status !== "live")
    return { ok: false, reason: "not_live" };
  return access;
}

/** Ends the session for everyone. */
export async function endSession(sessionId, deps = defaultDeps) {
  const access = await hostAccess(sessionId, deps);
  if (!access.ok) return access;
  const { session } = access;
  const at = new Date(deps.now());
  try {
    await deps.provider().endRoom(session.roomName);
  } catch (error) {
    console.error("[live] end room failed:", error?.message);
  }
  await deps.setSessionState(session.id, {
    status: "ended",
    ended_at: at.toISOString(),
  });
  await deps.recordLeave({ sessionId: session.id, at });
  return { ok: true };
}

/**
 * FR34: the host's actions on one student (turn off microphone / camera, remove) or on
 * everyone at once (mute_all / cameras_off_all).
 * Participants can't be turned back ON remotely (LiveKit protects privacy); students turn
 * their own microphone or camera back on, when the room allows it.
 */
export async function moderate(
  { sessionId, identity, action },
  deps = defaultDeps,
) {
  const access = await hostAccess(sessionId, deps);
  if (!access.ok) return access;
  const room = access.session.roomName;
  try {
    const provider = deps.provider();
    if (action === "mute_all" || action === "cameras_off_all") {
      const kind = action === "mute_all" ? "microphone" : "camera";
      const everyone = await provider.listParticipants(room);
      const students = everyone.filter(
        (p) => p.identity !== access.role.user.id && p.role !== "host",
      );
      await Promise.all(
        students.map((p) =>
          provider.turnOff(room, p.identity, kind).catch(() => false),
        ),
      );
      return { ok: true };
    }
    if (!identity || identity === access.role.user.id)
      return { ok: false, reason: "invalid" };
    if (action === "remove") {
      await provider.removeParticipant(room, identity);
      await deps.recordLeave({
        sessionId,
        participantId: identity,
        at: new Date(deps.now()),
      });
      return { ok: true };
    }
    const done = await provider.turnOff(
      room,
      identity,
      action === "camera_off" ? "camera" : "microphone",
    );
    return done
      ? { ok: true }
      : {
          ok: false,
          reason: action === "camera_off" ? "no_camera" : "no_microphone",
        };
  } catch (error) {
    console.error("[live] moderation failed:", error?.message);
    return { ok: false, reason: "provider_error" };
  }
}

/**
 * The room's switches: whether students may use their microphone, camera and screen share.
 * Saved on the session (so students who join later get them) and applied to everyone in
 * the room right away.
 */
export async function setStudentAllow(
  { sessionId, allow },
  deps = defaultDeps,
) {
  const access = await hostAccess(sessionId, deps);
  if (!access.ok) return access;
  const saved = await deps.setSessionState(sessionId, {
    students_can_talk: allow.talk,
    students_can_video: allow.video,
    students_can_share: allow.share,
  });
  if (!saved.ok) return saved;
  try {
    const provider = deps.provider();
    const room = access.session.roomName;
    const everyone = await provider.listParticipants(room);
    await Promise.all(
      everyone
        .filter((p) => p.identity !== access.role.user.id && p.role !== "host")
        .map((p) =>
          provider.setAllowed(room, p.identity, allow).catch(() => null),
        ),
    );
    return { ok: true };
  } catch (error) {
    console.error("[live] permission update failed:", error?.message);
    return { ok: false, reason: "provider_error" };
  }
}

/**
 * The host's live attendance list: every enrolled student, whether they're in the room now,
 * and their minutes so far (reconnects merged).
 */
export async function liveAttendance(sessionId, deps = defaultDeps) {
  const access = await sessionAccess(sessionId, deps);
  if (!access.ok) return access;
  if (!access.role.isOwner) return { ok: false, reason: "forbidden" };
  const [students, rows] = await Promise.all([
    deps.listEnrolledStudents(access.session.courseId),
    deps.listAttendance({ sessionIds: [sessionId] }),
  ]);
  if (!students.ok || !rows.ok) return { ok: false, reason: "unknown" };
  const now = deps.now();
  const studentRows = rows.rows.filter((r) => r.role === "student");
  const byStudent = attendanceByParticipant(studentRows, access.session, now);
  const present = new Set(
    studentRows.filter((r) => !r.leaveTime).map((r) => r.participantId),
  );
  return {
    ok: true,
    students: students.students
      .map((st) => {
        const a = byStudent.get(st.id);
        return {
          id: st.id,
          name: st.name,
          status: present.has(st.id) ? "present" : a ? "left" : "absent",
          minutes: a?.minutes ?? 0,
          firstJoin: a?.firstJoin ?? null,
        };
      })
      .sort(
        (x, y) =>
          ["present", "left", "absent"].indexOf(x.status) -
            ["present", "left", "absent"].indexOf(y.status) ||
          x.name.localeCompare(y.name),
      ),
  };
}

/* ------------------------------------------------------------ FR36 attendance */

/**
 * Attendance per session and per student for the owner. Students who never joined are
 * listed with 0 minutes so the report shows who was missing.
 */
export async function attendanceReport(courseId, deps = defaultDeps) {
  const owner = await ownerOf(courseId, deps);
  if (!owner.ok) return owner;
  const [list, students] = await Promise.all([
    deps.listCourseSessions(courseId),
    deps.listEnrolledStudents(courseId),
  ]);
  if (!list.ok || !students.ok) return { ok: false, reason: "unknown" };

  const now = deps.now();
  const held = list.sessions.filter((s) => s.startedAt);
  const attendance = await deps.listAttendance({
    sessionIds: held.map((s) => s.id),
  });
  if (!attendance.ok) return attendance;

  const sessions = held.map((s) => {
    const rows = attendance.rows.filter(
      (r) => r.sessionId === s.id && r.role === "student",
    );
    const length =
      s.endedAt && s.startedAt
        ? Math.max(
            1,
            Math.round(
              (Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60_000,
            ),
          )
        : s.durationMinutes;
    const byStudent = attendanceByParticipant(
      rows,
      { ...s, durationMinutes: length },
      now,
    );
    return {
      id: s.id,
      title: s.title,
      scheduledDate: s.scheduledDate,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      lengthMinutes: length,
      attendees: students.students.map((st) => {
        const a = byStudent.get(st.id);
        return {
          studentId: st.id,
          name: st.name,
          minutes: a?.minutes ?? 0,
          percent: a?.percent ?? 0,
          firstJoin: a?.firstJoin ?? null,
          attended: (a?.percent ?? 0) >= ATTENDED_PERCENT,
        };
      }),
    };
  });

  const perStudent = students.students.map((st) => {
    const rows = sessions.map((s) =>
      s.attendees.find((a) => a.studentId === st.id),
    );
    return {
      studentId: st.id,
      name: st.name,
      attended: rows.filter((r) => r?.attended).length,
      total: sessions.length,
      minutes: rows.reduce((sum, r) => sum + (r?.minutes ?? 0), 0),
    };
  });

  return {
    ok: true,
    course: owner.course,
    sessions: sessions.reverse(),
    perStudent,
  };
}

import { describe, it, expect, vi } from "vitest";
import {
  attendanceByParticipant,
  coveredMs,
  roomNameFor,
  sessionInputSchema,
  sessionPhase,
} from "@/lib/live/sessions";
import { createLiveKitProvider } from "@/lib/live/livekit-provider";
import { mergeLiveSessions } from "@/lib/study-plan/schedule";
import {
  attendanceReport,
  cancelSession,
  editSession,
  endSession,
  joinSession,
  listSessions,
  liveAttendance,
  setStudentAllow,
  moderate,
  scheduleSession,
} from "@/services/live-session-service";

const COURSE = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-11-12T10:00:00Z");

const base = {
  id: SESSION,
  courseId: COURSE,
  instructorId: "owner",
  title: "Threads",
  description: "",
  scheduledDate: "2026-11-12T10:00:00Z",
  durationMinutes: 60,
  status: "scheduled",
  roomName: roomNameFor(SESSION),
  startedAt: null,
  endedAt: null,
  allow: { talk: true, video: true, share: false },
};

/* ------------------------------------------------------------------ rules */

describe("session rules", () => {
  it("turns a start and end time into a length, and rejects bad ranges", () => {
    const ok = sessionInputSchema.safeParse({
      title: " Week 1 ",
      description: "",
      startsAt: "2026-11-13T15:00:00.000Z",
      endsAt: "2026-11-13T16:30:00.000Z",
    });
    expect(ok.success).toBe(true);
    expect(ok.data).toEqual({
      title: "Week 1",
      description: null,
      startsAt: "2026-11-13T15:00:00.000Z",
      durationMinutes: 90,
    });

    const issue = (endsAt) =>
      sessionInputSchema.safeParse({
        title: "x",
        startsAt: "2026-11-13T15:00:00Z",
        endsAt,
      }).error?.issues[0].message;
    expect(issue("2026-11-13T14:00:00Z")).toBe("end_before_start");
    expect(issue("2026-11-13T15:05:00Z")).toBe("bad_length");
    expect(issue("2026-11-14T00:00:00Z")).toBe("bad_length");
    expect(
      sessionInputSchema.safeParse({
        title: "x",
        startsAt: "tomorrow",
        endsAt: "later",
      }).success,
    ).toBe(false);
  });

  it("works out the phase from status and time", () => {
    const at = (iso) => Date.parse(iso);
    expect(sessionPhase(base, at("2026-11-12T09:00:00Z"))).toBe("upcoming");
    expect(sessionPhase(base, at("2026-11-12T09:40:00Z"))).toBe("open");
    expect(sessionPhase(base, at("2026-11-12T10:59:00Z"))).toBe("open");
    // Not started by its end time: it wasn't held.
    expect(sessionPhase(base, at("2026-11-12T11:00:00Z"))).toBe("missed");
    const live = { ...base, status: "live", startedAt: "2026-11-12T10:05:00Z" };
    expect(sessionPhase(live, at("2026-11-12T11:10:00Z"))).toBe("live");
    // A live session closes 15 minutes after its end time.
    expect(sessionPhase(live, at("2026-11-12T11:16:00Z"))).toBe("ended");
    expect(sessionPhase({ ...base, status: "cancelled" }, NOW)).toBe(
      "cancelled",
    );
  });

  it("merges overlapping joins so reconnects aren't double-counted", () => {
    expect(
      coveredMs([
        [0, 10],
        [5, 20],
        [30, 40],
        [40, 35],
      ]),
    ).toBe(30);
    const map = attendanceByParticipant(
      [
        {
          participantId: "a",
          joinTime: "2026-11-12T10:00:00Z",
          leaveTime: "2026-11-12T10:20:00Z",
        },
        {
          participantId: "a",
          joinTime: "2026-11-12T10:15:00Z",
          leaveTime: "2026-11-12T10:40:00Z",
        },
        {
          participantId: "b",
          joinTime: "2026-11-12T10:50:00Z",
          leaveTime: null,
        },
      ],
      { durationMinutes: 60, endedAt: "2026-11-12T11:00:00Z" },
    );
    expect(map.get("a")).toMatchObject({ minutes: 40, percent: 67, joins: 2 });
    expect(map.get("b")).toMatchObject({ minutes: 10, percent: 17 });
  });

  it("adds upcoming live sessions to a study plan as dated events", () => {
    const tasks = [
      { kind: "material", title: "U1", scheduledOn: "2026-11-12", minutes: 30 },
      { kind: "quiz", title: "Q", scheduledOn: "2026-11-15", minutes: 20 },
    ];
    const merged = mergeLiveSessions(
      tasks,
      [
        {
          id: "s1",
          title: "Live 1",
          scheduledDate: "2026-11-12T15:00:00Z",
          durationMinutes: 60,
        },
        {
          id: "old",
          title: "Past",
          scheduledDate: "2026-11-01T15:00:00Z",
          durationMinutes: 60,
        },
      ],
      { today: "2026-11-12" },
    );
    expect(merged.map((t) => `${t.scheduledOn}:${t.kind}`)).toEqual([
      "2026-11-12:live",
      "2026-11-12:material",
      "2026-11-15:quiz",
    ]);
  });
});

/* ------------------------------------------------- real LiveKit primitives */

const config = {
  LIVEKIT_URL: "wss://example.livekit.cloud",
  LIVEKIT_API_KEY: "APIkey123",
  LIVEKIT_API_SECRET: "secret-secret-secret-secret-secret-1234",
  LIVE_TOKEN_TTL_MINUTES: 90,
};

function payload(jwt) {
  return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
}

describe("LiveKit provider", () => {
  const provider = createLiveKitProvider(config);

  it("issues room-scoped, time-limited tokens; only the host administers the room", async () => {
    const student = payload(
      await provider.issueToken({
        room: "sanad-1",
        identity: "u1",
        name: "Sara",
        role: "student",
        allow: { talk: true, video: false, share: false },
      }),
    );
    // Only what the room allows: here the microphone, not the camera or screen.
    expect(student.video.canPublishSources).toEqual(["microphone"]);
    expect(student.sub).toBe("u1");
    expect(student.name).toBe("Sara");
    expect(student.video).toMatchObject({
      room: "sanad-1",
      roomJoin: true,
      canPublish: true,
      canPublishData: true,
    });
    expect(student.video.roomAdmin).toBeFalsy();
    expect(student.video.roomRecord).toBeFalsy();
    expect(student.exp - student.nbf).toBe(90 * 60);

    const host = payload(
      await provider.issueToken({
        room: "sanad-1",
        identity: "t1",
        name: "T",
        role: "host",
      }),
    );
    expect(host.video).toMatchObject({
      roomAdmin: true,
      room: "sanad-1",
      canPublish: true,
    });
    expect(host.video.canPublishSources).toBeUndefined();

    const silenced = payload(
      await provider.issueToken({
        room: "sanad-1",
        identity: "u2",
        name: "Ali",
        role: "student",
        allow: { talk: false, video: false, share: false },
      }),
    );
    expect(silenced.video.canPublish).toBe(false);
    // Recording isn't offered: nobody may start one.
    expect(host.video.roomRecord).toBeFalsy();
  });
});

/* -------------------------------------------------------------- service */

function deps(overrides = {}) {
  const state = { session: { ...base } };
  const provider = {
    serverUrl: config.LIVEKIT_URL,
    issueToken: vi.fn(async () => "jwt"),
    endRoom: vi.fn(async () => {}),
    removeParticipant: vi.fn(async () => {}),
    turnOff: vi.fn(async () => true),
    setAllowed: vi.fn(async () => {}),
    listParticipants: vi.fn(async () => [
      { identity: "owner", role: "host" },
      { identity: "s1", role: "student" },
      { identity: "s2", role: "student" },
    ]),
  };
  return {
    state,
    provider: () => provider,
    p: provider,
    isConfigured: () => true,
    getCourseRole: vi.fn(async () => ({
      ok: true,
      user: { id: "owner", name: "Teacher" },
      course: {
        id: COURSE,
        title: "OS",
        status: "published",
        academyId: "acad",
      },
      isOwner: true,
      isEnrolled: false,
    })),
    getSession: vi.fn(async () => ({ ok: true, session: state.session })),
    listCourseSessions: vi.fn(async () => ({
      ok: true,
      sessions: [state.session],
    })),
    createSession: vi.fn(async (x) => ({
      ok: true,
      session: { ...base, ...x, scheduledDate: x.startsAt },
    })),
    updateSession: vi.fn(async (_id, patch) => ({
      ok: true,
      session: {
        ...state.session,
        ...patch,
        scheduledDate: patch.startsAt ?? state.session.scheduledDate,
      },
    })),
    setSessionState: vi.fn(async () => ({ ok: true })),
    liveCapacity: vi.fn(async () => ({ limit: 2, live: 0 })),
    recordJoin: vi.fn(async () => ({ ok: true })),
    recordLeave: vi.fn(async () => ({ ok: true })),
    listAttendance: vi.fn(async () => ({ ok: true, rows: [] })),
    listEnrolledStudents: vi.fn(async () => ({
      ok: true,
      students: [
        { id: "s1", name: "Sara" },
        { id: "s2", name: "Ali" },
      ],
    })),
    notifyStudents: vi.fn(async () => ({ ok: true, sent: 2 })),
    newId: () => SESSION,
    now: () => NOW,
    ...overrides,
  };
}

const student = (extra = {}) =>
  vi.fn(async () => ({
    ok: true,
    user: { id: "s1", name: "Sara" },
    course: { id: COURSE, title: "OS", status: "published", academyId: "acad" },
    isOwner: false,
    isEnrolled: true,
    ...extra,
  }));

const input = {
  title: "Week 1",
  description: null,
  startsAt: "2026-11-13T15:00:00.000Z",
  durationMinutes: 60,
};

describe("scheduling", () => {
  it("lets the owner schedule and notifies enrolled students", async () => {
    const d = deps();
    const r = await scheduleSession(COURSE, input, d);
    expect(r.ok).toBe(true);
    expect(d.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        id: SESSION,
        roomName: `sanad-${SESSION}`,
        courseId: COURSE,
      }),
    );
    expect(d.notifyStudents).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "live_scheduled",
        actionUrl: `/dashboard/learning/${COURSE}/live`,
      }),
    );
  });

  it("refuses students, past dates and archived courses", async () => {
    expect(
      await scheduleSession(COURSE, input, deps({ getCourseRole: student() })),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(
      await scheduleSession(
        COURSE,
        { ...input, startsAt: "2026-11-10T10:00:00Z" },
        deps(),
      ),
    ).toEqual({ ok: false, reason: "past_date" });
    const archived = deps({
      getCourseRole: vi.fn(async () => ({
        ok: true,
        isOwner: true,
        course: { status: "archived" },
        user: {},
      })),
    });
    expect(await scheduleSession(COURSE, input, archived)).toEqual({
      ok: false,
      reason: "archived",
    });
  });

  it("notifies only when the time changes, and on cancel", async () => {
    const d = deps();
    await editSession(
      SESSION,
      { ...input, startsAt: base.scheduledDate, durationMinutes: 60 },
      d,
    );
    expect(d.notifyStudents).not.toHaveBeenCalled();
    await editSession(SESSION, input, d);
    expect(d.notifyStudents).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "live_rescheduled" }),
    );
    await cancelSession(SESSION, d);
    expect(d.notifyStudents).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "live_cancelled" }),
    );
  });

  it("hides past cancelled sessions from students", async () => {
    const d = deps({ getCourseRole: student() });
    d.state.session = {
      ...base,
      status: "cancelled",
      scheduledDate: "2026-11-01T10:00:00Z",
    };
    const r = await listSessions(COURSE, d);
    expect(r.sessions).toEqual([]);
  });

  it("doesn't show students where an unpublished recording is stored", async () => {
    const d = deps({ getCourseRole: student() });
    d.state.session = {
      ...base,
      recording: {
        status: "processing",
        egressId: "EG_1",
        path: `${COURSE}/recordings/x.mp4`,
        materialId: null,
      },
    };
    const r = await listSessions(COURSE, d);
    expect(r.sessions[0].recording).toEqual({
      status: "processing",
      materialId: null,
    });
  });
});

describe("joining", () => {
  it("starts the session when the owner opens it in its window, and records the host join", async () => {
    const d = deps();
    const r = await joinSession(SESSION, d);
    expect(r).toMatchObject({
      ok: true,
      token: "jwt",
      host: true,
      serverUrl: config.LIVEKIT_URL,
    });
    expect(d.setSessionState).toHaveBeenCalledWith(
      SESSION,
      expect.objectContaining({ status: "live" }),
    );
    expect(d.notifyStudents).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "live_started" }),
    );
    expect(d.p.issueToken).toHaveBeenCalledWith(
      expect.objectContaining({
        room: `sanad-${SESSION}`,
        identity: "owner",
        role: "host",
      }),
    );
    expect(d.recordJoin).toHaveBeenCalledWith(
      expect.objectContaining({ participantId: "owner", role: "host" }),
    );
  });

  it("enforces the academy's live session limit (NFR13)", async () => {
    const d = deps({
      liveCapacity: vi.fn(async () => ({ limit: 2, live: 2 })),
    });
    expect(await joinSession(SESSION, d)).toEqual({
      ok: false,
      reason: "academy_limit",
    });
    expect(d.p.issueToken).not.toHaveBeenCalled();
  });

  it("lets enrolled students in only while live, as non-admin participants", async () => {
    const waiting = deps({ getCourseRole: student() });
    expect(await joinSession(SESSION, waiting)).toEqual({
      ok: false,
      reason: "not_started",
    });

    const live = deps({ getCourseRole: student() });
    live.state.session = {
      ...base,
      status: "live",
      startedAt: "2026-11-12T10:00:00Z",
    };
    const r = await joinSession(SESSION, live);
    expect(r).toMatchObject({ ok: true, host: false });
    expect(live.p.issueToken).toHaveBeenCalledWith(
      expect.objectContaining({
        identity: "s1",
        role: "student",
        allow: { talk: true, video: true, share: false },
      }),
    );
    expect(live.setSessionState).not.toHaveBeenCalled();

    const stranger = deps({ getCourseRole: student({ isEnrolled: false }) });
    stranger.state.session = live.state.session;
    expect(await joinSession(SESSION, stranger)).toEqual({
      ok: false,
      reason: "forbidden",
    });
  });

  it("refuses to start too early, and reports a missing configuration", async () => {
    const early = deps();
    early.state.session = { ...base, scheduledDate: "2026-11-12T12:00:00Z" };
    expect(await joinSession(SESSION, early)).toEqual({
      ok: false,
      reason: "too_early",
    });
    expect(
      await joinSession(SESSION, deps({ isConfigured: () => false })),
    ).toEqual({ ok: false, reason: "not_configured" });
  });
});

describe("host controls", () => {
  const liveDeps = (extra) => {
    const d = deps(extra);
    d.state.session = {
      ...base,
      status: "live",
      startedAt: "2026-11-12T10:00:00Z",
    };
    return d;
  };

  it("turns off a student's microphone or camera, removes them, but never the host", async () => {
    const d = liveDeps();
    expect(
      await moderate({ sessionId: SESSION, identity: "s1", action: "mute" }, d),
    ).toEqual({ ok: true });
    expect(d.p.turnOff).toHaveBeenCalledWith(
      `sanad-${SESSION}`,
      "s1",
      "microphone",
    );
    expect(
      await moderate(
        { sessionId: SESSION, identity: "s1", action: "camera_off" },
        d,
      ),
    ).toEqual({ ok: true });
    expect(d.p.turnOff).toHaveBeenLastCalledWith(
      `sanad-${SESSION}`,
      "s1",
      "camera",
    );
    expect(
      await moderate(
        { sessionId: SESSION, identity: "s1", action: "remove" },
        d,
      ),
    ).toEqual({ ok: true });
    expect(d.recordLeave).toHaveBeenCalledWith(
      expect.objectContaining({ participantId: "s1" }),
    );
    expect(
      await moderate(
        { sessionId: SESSION, identity: "owner", action: "remove" },
        d,
      ),
    ).toEqual({ ok: false, reason: "invalid" });
    d.p.turnOff.mockResolvedValueOnce(false);
    expect(
      await moderate(
        { sessionId: SESSION, identity: "s2", action: "camera_off" },
        d,
      ),
    ).toEqual({ ok: false, reason: "no_camera" });

    const s = liveDeps({ getCourseRole: student() });
    expect(
      await moderate(
        { sessionId: SESSION, identity: "s2", action: "remove" },
        s,
      ),
    ).toEqual({ ok: false, reason: "forbidden" });
  });

  it("mutes everyone / turns all cameras off, skipping the host", async () => {
    const d = liveDeps();
    expect(
      await moderate({ sessionId: SESSION, action: "mute_all" }, d),
    ).toEqual({ ok: true });
    expect(d.p.turnOff.mock.calls.map((c) => c[1])).toEqual(["s1", "s2"]);
    expect(
      await moderate({ sessionId: SESSION, action: "cameras_off_all" }, d),
    ).toEqual({ ok: true });
    expect(d.p.turnOff).toHaveBeenLastCalledWith(
      `sanad-${SESSION}`,
      "s2",
      "camera",
    );
  });

  it("switches what students may publish for the room and everyone already in it", async () => {
    const d = liveDeps();
    const allow = { talk: false, video: true, share: false };
    expect(await setStudentAllow({ sessionId: SESSION, allow }, d)).toEqual({
      ok: true,
    });
    expect(d.setSessionState).toHaveBeenCalledWith(SESSION, {
      students_can_talk: false,
      students_can_video: true,
      students_can_share: false,
    });
    expect(d.p.setAllowed.mock.calls.map((c) => c[1])).toEqual(["s1", "s2"]);
    expect(d.p.setAllowed).toHaveBeenCalledWith(
      `sanad-${SESSION}`,
      "s1",
      allow,
    );
    expect(
      await setStudentAllow(
        { sessionId: SESSION, allow },
        liveDeps({ getCourseRole: student() }),
      ),
    ).toEqual({
      ok: false,
      reason: "forbidden",
    });
  });

  it("lists live attendance: here now, left, not joined", async () => {
    const d = liveDeps({
      listAttendance: vi.fn(async () => ({
        ok: true,
        rows: [
          {
            sessionId: SESSION,
            participantId: "s2",
            role: "student",
            joinTime: "2026-11-12T09:40:00Z",
            leaveTime: null,
          },
          {
            sessionId: SESSION,
            participantId: "s1",
            role: "student",
            joinTime: "2026-11-12T09:30:00Z",
            leaveTime: "2026-11-12T09:45:00Z",
          },
        ],
      })),
      listEnrolledStudents: vi.fn(async () => ({
        ok: true,
        students: [
          { id: "s1", name: "Sara" },
          { id: "s2", name: "Ali" },
          { id: "s3", name: "Huda" },
        ],
      })),
    });
    const r = await liveAttendance(SESSION, d);
    expect(r.students).toEqual([
      expect.objectContaining({ id: "s2", status: "present", minutes: 20 }),
      expect.objectContaining({ id: "s1", status: "left", minutes: 15 }),
      expect.objectContaining({ id: "s3", status: "absent", minutes: 0 }),
    ]);
    expect(
      await liveAttendance(SESSION, deps({ getCourseRole: student() })),
    ).toEqual({ ok: false, reason: "forbidden" });
  });

  it("ends the room for everyone and closes attendance", async () => {
    const d = liveDeps();
    expect(await endSession(SESSION, d)).toEqual({ ok: true });
    expect(d.p.endRoom).toHaveBeenCalledWith(`sanad-${SESSION}`);
    expect(d.setSessionState).toHaveBeenCalledWith(
      SESSION,
      expect.objectContaining({ status: "ended" }),
    );
    expect(d.recordLeave).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: SESSION }),
    );
    expect(d.recordLeave.mock.calls[0][0].participantId).toBeUndefined();
  });
});

describe("attendance report", () => {
  it("lists every enrolled student per held session, including absentees", async () => {
    const d = deps({
      listAttendance: vi.fn(async () => ({
        ok: true,
        rows: [
          {
            sessionId: SESSION,
            participantId: "s1",
            role: "student",
            joinTime: "2026-11-12T10:00:00Z",
            leaveTime: "2026-11-12T10:45:00Z",
          },
          {
            sessionId: SESSION,
            participantId: "owner",
            role: "host",
            joinTime: "2026-11-12T10:00:00Z",
            leaveTime: null,
          },
        ],
      })),
    });
    d.state.session = {
      ...base,
      status: "ended",
      startedAt: "2026-11-12T10:00:00Z",
      endedAt: "2026-11-12T11:00:00Z",
    };
    const r = await attendanceReport(COURSE, d);
    expect(r.sessions[0].attendees).toEqual([
      expect.objectContaining({
        studentId: "s1",
        minutes: 45,
        percent: 75,
        attended: true,
      }),
      expect.objectContaining({ studentId: "s2", minutes: 0, attended: false }),
    ]);
    expect(r.perStudent).toEqual([
      { studentId: "s1", name: "Sara", attended: 1, total: 1, minutes: 45 },
      { studentId: "s2", name: "Ali", attended: 0, total: 1, minutes: 0 },
    ]);
    expect(
      await attendanceReport(COURSE, deps({ getCourseRole: student() })),
    ).toEqual({ ok: false, reason: "forbidden" });
  });
});

import { describe, it, expect, vi } from "vitest";
import {
  handleRecordingEnded,
  recordingPath,
  startRecording,
  stopRecording,
  syncRecording,
} from "@/services/live-recording-service";

const COURSE = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-11-18T10:00:00Z");
const PATH = `${COURSE}/recordings/${SESSION}-${NOW}.mp4`;

const liveSession = {
  id: SESSION,
  courseId: COURSE,
  title: "Threads",
  status: "live",
  roomName: `sanad-${SESSION}`,
  recording: { status: "none", egressId: null, path: null },
};

const withRecording = (session, recording) => ({
  ...session,
  recording: { ...session.recording, ...recording },
});

function makeDeps(overrides = {}) {
  const provider = {
    startRecording: vi.fn(async () => "EG_1"),
    stopRecording: vi.fn(async () => {}),
    getRecording: vi.fn(async () => ({ status: "active" })),
  };
  return {
    getSession: vi.fn(async () => ({ ok: true, session: liveSession })),
    getCourseRole: vi.fn(async () => ({
      ok: true,
      isOwner: true,
      isEnrolled: false,
      course: { id: COURSE, title: "OS" },
    })),
    setRecording: vi.fn(async () => ({ ok: true, updated: true })),
    publishRecording: vi.fn(async () => ({ ok: true, materialId: "m1" })),
    isRecordingConfigured: () => true,
    provider: () => provider,
    now: () => NOW,
    providerMock: provider,
    ...overrides,
  };
}

const sessionIs = (session) => vi.fn(async () => ({ ok: true, session }));

describe("recordingPath", () => {
  it("stores recordings in the course's own folder of the materials bucket", () => {
    expect(recordingPath(COURSE, SESSION, NOW)).toBe(PATH);
  });
});

describe("startRecording (FR35)", () => {
  it("claims the recording state before starting, then saves the recording id", async () => {
    const deps = makeDeps();
    expect(await startRecording(SESSION, deps)).toEqual({ ok: true });
    expect(deps.setRecording).toHaveBeenNthCalledWith(
      1,
      SESSION,
      { status: "recording", path: PATH, egressId: null },
      { from: ["none", "failed", "ready"] },
    );
    expect(deps.providerMock.startRecording).toHaveBeenCalledWith(
      liveSession.roomName,
      PATH,
    );
    expect(deps.setRecording).toHaveBeenNthCalledWith(
      2,
      SESSION,
      { egressId: "EG_1" },
      { from: ["recording"] },
    );
  });

  it("is only for the host", async () => {
    const deps = makeDeps({
      getCourseRole: vi.fn(async () => ({
        ok: true,
        isOwner: false,
        isEnrolled: true,
        course: { id: COURSE },
      })),
    });
    expect(await startRecording(SESSION, deps)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(deps.providerMock.startRecording).not.toHaveBeenCalled();
  });

  it("needs the session to be live", async () => {
    const deps = makeDeps({
      getSession: sessionIs({ ...liveSession, status: "scheduled" }),
    });
    expect(await startRecording(SESSION, deps)).toEqual({
      ok: false,
      reason: "not_live",
    });
  });

  it("is off until recording storage is configured", async () => {
    const deps = makeDeps({ isRecordingConfigured: () => false });
    expect(await startRecording(SESSION, deps)).toEqual({
      ok: false,
      reason: "recording_not_configured",
    });
  });

  it("does not start a second recording while one is running", async () => {
    const deps = makeDeps({
      getSession: sessionIs(
        withRecording(liveSession, { status: "recording" }),
      ),
    });
    expect(await startRecording(SESSION, deps)).toEqual({ ok: true });
    expect(deps.providerMock.startRecording).not.toHaveBeenCalled();
  });

  it("waits until the previous recording is saved", async () => {
    const deps = makeDeps({
      getSession: sessionIs(
        withRecording(liveSession, { status: "processing" }),
      ),
    });
    expect(await startRecording(SESSION, deps)).toEqual({
      ok: false,
      reason: "recording_busy",
    });
    expect(deps.providerMock.startRecording).not.toHaveBeenCalled();
  });

  it("loses a race with a second start call without starting twice", async () => {
    const deps = makeDeps({
      setRecording: vi.fn(async () => ({ ok: true, updated: false })),
    });
    expect(await startRecording(SESSION, deps)).toEqual({
      ok: false,
      reason: "recording_busy",
    });
    expect(deps.providerMock.startRecording).not.toHaveBeenCalled();
  });

  it("gives the claim back when the provider fails", async () => {
    const deps = makeDeps();
    deps.providerMock.startRecording.mockRejectedValueOnce(new Error("down"));
    expect(await startRecording(SESSION, deps)).toEqual({
      ok: false,
      reason: "provider_error",
    });
    expect(deps.setRecording).toHaveBeenLastCalledWith(
      SESSION,
      { status: "none" },
      { from: ["recording"] },
    );
  });
});

describe("stopRecording (FR35)", () => {
  const recordingNow = withRecording(liveSession, {
    status: "recording",
    egressId: "EG_1",
    path: PATH,
  });

  it("marks the recording as saving, then stops it", async () => {
    const deps = makeDeps({ getSession: sessionIs(recordingNow) });
    expect(await stopRecording(SESSION, deps)).toEqual({ ok: true });
    expect(deps.setRecording).toHaveBeenCalledWith(
      SESSION,
      { status: "processing" },
      { from: ["recording"] },
    );
    expect(deps.providerMock.stopRecording).toHaveBeenCalledWith("EG_1");
  });

  it("puts the state back when the provider can't stop it", async () => {
    const deps = makeDeps({ getSession: sessionIs(recordingNow) });
    deps.providerMock.stopRecording.mockRejectedValueOnce(new Error("down"));
    expect(await stopRecording(SESSION, deps)).toEqual({
      ok: false,
      reason: "provider_error",
    });
    expect(deps.setRecording).toHaveBeenLastCalledWith(
      SESSION,
      { status: "recording" },
      { from: ["processing"] },
    );
  });

  it("does nothing when nothing is recording", async () => {
    const deps = makeDeps();
    expect(await stopRecording(SESSION, deps)).toEqual({ ok: true });
    expect(deps.providerMock.stopRecording).not.toHaveBeenCalled();
  });
});

describe("syncRecording (FR66)", () => {
  const processing = withRecording(
    { ...liveSession, status: "ended" },
    { status: "processing", egressId: "EG_1", path: PATH },
  );

  it("publishes a finished recording as course material", async () => {
    const deps = makeDeps();
    deps.providerMock.getRecording.mockResolvedValueOnce({
      status: "complete",
      sizeBytes: 1234,
    });
    expect(await syncRecording(processing, deps)).toEqual({
      ok: true,
      status: "ready",
    });
    expect(deps.publishRecording).toHaveBeenCalledWith({
      sessionId: SESSION,
      sizeBytes: 1234,
    });
  });

  it("waits while the recording is still uploading", async () => {
    const deps = makeDeps();
    expect(await syncRecording(processing, deps)).toEqual({
      ok: true,
      status: "processing",
    });
    expect(deps.publishRecording).not.toHaveBeenCalled();
  });

  it("marks a failed recording", async () => {
    const deps = makeDeps();
    deps.providerMock.getRecording.mockResolvedValueOnce({ status: "failed" });
    expect(await syncRecording(processing, deps)).toEqual({
      ok: true,
      status: "failed",
    });
    expect(deps.setRecording).toHaveBeenCalledWith(
      SESSION,
      { status: "failed" },
      { from: ["recording", "processing"] },
    );
  });

  it("leaves a running recording alone while the session is live", async () => {
    const deps = makeDeps();
    await syncRecording(
      withRecording(liveSession, { status: "recording", egressId: "EG_1" }),
      deps,
    );
    expect(deps.providerMock.getRecording).not.toHaveBeenCalled();
  });

  it("leaves sessions alone that have nothing to publish", async () => {
    const deps = makeDeps();
    for (const status of ["none", "ready", "failed"]) {
      await syncRecording(withRecording(processing, { status }), deps);
    }
    expect(deps.providerMock.getRecording).not.toHaveBeenCalled();
  });
});

describe("handleRecordingEnded (LiveKit webhook)", () => {
  it("publishes the recording of the session it belongs to", async () => {
    const ended = withRecording(
      { ...liveSession, status: "ended" },
      { status: "processing", egressId: "EG_1", path: PATH },
    );
    const deps = makeDeps({
      getSessionByRecording: vi.fn(async () => ({ ok: true, session: ended })),
    });
    deps.providerMock.getRecording.mockResolvedValueOnce({
      status: "complete",
      sizeBytes: 10,
    });
    expect(await handleRecordingEnded("EG_1", deps)).toEqual({
      ok: true,
      status: "ready",
    });
    expect(deps.getSessionByRecording).toHaveBeenCalledWith("EG_1");
    expect(deps.publishRecording).toHaveBeenCalledTimes(1);
  });

  it("checks a recording that ended on its own while the session is still live", async () => {
    const deps = makeDeps({
      getSessionByRecording: vi.fn(async () => ({
        ok: true,
        session: withRecording(liveSession, {
          status: "recording",
          egressId: "EG_1",
          path: PATH,
        }),
      })),
    });
    deps.providerMock.getRecording.mockResolvedValueOnce({
      status: "complete",
      sizeBytes: 10,
    });
    expect(await handleRecordingEnded("EG_1", deps)).toEqual({
      ok: true,
      status: "ready",
    });
  });

  it("asks LiveKit to retry when the file isn't saved yet", async () => {
    const deps = makeDeps({
      getSessionByRecording: vi.fn(async () => ({
        ok: true,
        session: withRecording(
          { ...liveSession, status: "ended" },
          { status: "processing", egressId: "EG_1", path: PATH },
        ),
      })),
    });
    expect(await handleRecordingEnded("EG_1", deps)).toEqual({
      ok: false,
      reason: "not_ready",
    });
  });

  it("ignores recordings that belong to no session", async () => {
    const deps = makeDeps({
      getSessionByRecording: vi.fn(async () => ({
        ok: false,
        reason: "not_found",
      })),
    });
    expect(await handleRecordingEnded("EG_X", deps)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(deps.publishRecording).not.toHaveBeenCalled();
  });
});

import {
  getLiveProvider,
  isRecordingConfigured,
  LiveNotConfiguredError,
} from "@/lib/live/provider";
import {
  getCourseRole,
  getSession,
  getSessionByRecording,
  publishRecording,
  setRecording,
} from "@/repositories/live-session-repository";

/**
 * Live session recording (FR35) and publishing it as course material (FR66).
 *
 * The host starts and stops recording while the session is live. LiveKit records the room
 * and uploads an MP4 straight into the course's folder of the course-materials bucket.
 * Ending the session also ends the recording. Once LiveKit reports the file complete,
 * syncRecording() adds it to the course as a video material, so enrolled students see it
 * with the other materials (and its completion counts toward progress, FR61).
 *
 * Recording states: none -> recording -> processing -> ready | failed.
 */

export const defaultDeps = {
  getSession,
  getSessionByRecording,
  getCourseRole,
  setRecording,
  publishRecording,
  isRecordingConfigured: () => isRecordingConfigured(),
  provider: () => getLiveProvider(),
  now: () => Date.now(),
};

/** Where a recording is stored: inside the course's folder, like every other material. */
export function recordingPath(courseId, sessionId, at) {
  return `${courseId}/recordings/${sessionId}-${at}.mp4`;
}

async function hostOf(sessionId, deps) {
  const found = await deps.getSession(sessionId);
  if (!found.ok) return found;
  const role = await deps.getCourseRole(found.session.courseId);
  if (!role.ok) return role;
  if (!role.isOwner) return { ok: false, reason: "forbidden" };
  return { ok: true, session: found.session };
}

// A new recording may start from these states; "processing" means the last one is still saving.
const STARTABLE = ["none", "failed", "ready"];

export async function startRecording(sessionId, deps = defaultDeps) {
  const access = await hostOf(sessionId, deps);
  if (!access.ok) return access;
  const { session } = access;
  if (session.status !== "live") return { ok: false, reason: "not_live" };
  if (!deps.isRecordingConfigured())
    return { ok: false, reason: "recording_not_configured" };
  const current = session.recording?.status ?? "none";
  if (current === "recording") return { ok: true };
  if (!STARTABLE.includes(current))
    return { ok: false, reason: "recording_busy" };

  // Claim the state first, so two start calls (two tabs, a double click) can't both
  // start a recording.
  const path = recordingPath(session.courseId, session.id, deps.now());
  const claim = await deps.setRecording(
    session.id,
    { status: "recording", path, egressId: null },
    { from: STARTABLE },
  );
  if (!claim.ok) return claim;
  if (!claim.updated) return { ok: false, reason: "recording_busy" };

  let egressId;
  try {
    egressId = await deps.provider().startRecording(session.roomName, path);
  } catch (error) {
    await deps.setRecording(
      session.id,
      { status: current },
      { from: ["recording"] },
    );
    if (error instanceof LiveNotConfiguredError)
      return { ok: false, reason: "recording_not_configured" };
    console.error("[live] start recording failed:", error?.message);
    return { ok: false, reason: "provider_error" };
  }
  const saved = await deps.setRecording(
    session.id,
    { egressId },
    { from: ["recording"] },
  );
  return saved.ok ? { ok: true } : saved;
}

export async function stopRecording(sessionId, deps = defaultDeps) {
  const access = await hostOf(sessionId, deps);
  if (!access.ok) return access;
  const { session } = access;
  if (session.recording?.status !== "recording") return { ok: true };

  // "processing" first: LiveKit may report the end before stopEgress returns.
  const claim = await deps.setRecording(
    session.id,
    { status: "processing" },
    { from: ["recording"] },
  );
  if (!claim.ok) return claim;
  if (!claim.updated) return { ok: true };
  try {
    await deps.provider().stopRecording(session.recording.egressId);
  } catch (error) {
    await deps.setRecording(
      session.id,
      { status: "recording" },
      { from: ["processing"] },
    );
    console.error("[live] stop recording failed:", error?.message);
    return { ok: false, reason: "provider_error" };
  }
  return { ok: true };
}

/**
 * FR66: checks a recording that may have finished and publishes it. Called for the owner's
 * sessions when they open the live page, and by the LiveKit webhook when a recording ends.
 * The caller has already authorized access to `session`.
 */
export async function syncRecording(
  session,
  deps = defaultDeps,
  { ended = false } = {},
) {
  const status = session.recording?.status;
  if (status !== "recording" && status !== "processing")
    return { ok: true, status: status ?? "none" };
  // A recording keeps going until the host stops it or the session ends, unless LiveKit
  // says it ended on its own (`ended`: time limit, error).
  if (status === "recording" && session.status === "live" && !ended)
    return { ok: true, status };

  let info;
  try {
    info = await deps.provider().getRecording(session.recording.egressId);
  } catch (error) {
    console.error("[live] recording status unavailable:", error?.message);
    return { ok: false, reason: "provider_error" };
  }

  if (info.status === "complete") {
    // One transaction in the database: claims the session, adds the material, links it.
    const published = await deps.publishRecording({
      sessionId: session.id,
      sizeBytes: info.sizeBytes ?? null,
    });
    return published.ok ? { ok: true, status: "ready" } : published;
  }
  if (info.status === "failed") {
    await deps.setRecording(
      session.id,
      { status: "failed" },
      { from: ["recording", "processing"] },
    );
    return { ok: true, status: "failed" };
  }
  if (status === "recording")
    await deps.setRecording(
      session.id,
      { status: "processing" },
      { from: ["recording"] },
    );
  return { ok: true, status: "processing" };
}

/** Syncs every unfinished recording of a course the caller owns. Never throws. */
export async function syncCourseRecordings(sessions, deps = defaultDeps) {
  for (const session of sessions) {
    try {
      await syncRecording(session, deps);
    } catch (error) {
      console.error("[live] recording sync failed:", error?.message);
    }
  }
}

/**
 * LiveKit's "egress_ended" webhook: publish that recording. "not_ready" makes the route
 * answer 503 so LiveKit delivers the event again once the file is saved.
 */
export async function handleRecordingEnded(egressId, deps = defaultDeps) {
  const found = await deps.getSessionByRecording(egressId);
  if (!found.ok) return found;
  const result = await syncRecording(found.session, deps, { ended: true });
  if (result.ok && result.status === "processing")
    return { ok: false, reason: "not_ready" };
  return result;
}

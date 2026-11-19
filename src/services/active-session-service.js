import { sessionIdFromAccessToken } from "@/lib/auth/active-session";
import {
  claimSession,
  listOpenLiveRooms,
} from "@/repositories/active-session-repository";
import { recordLeave } from "@/repositories/live-session-repository";
import { getLiveProvider } from "@/lib/live/provider";

/**
 * NFR04: after every sign-in, the new session becomes the only active one on its site.
 * The replaced session is deleted (claim_active_session) and the proxy turns it away; any
 * live call it was in on this site is ended too, so a live connection never outlives its
 * auth session.
 */

const defaultDeps = {
  claim: claimSession,
  listOpenLiveRooms,
  recordLeave,
  provider: getLiveProvider,
  now: () => Date.now(),
};

/** Calls on this site: an academy's own courses there; on SANAD, the calls the user hosts. */
function onSite(room, site) {
  if (site === "platform") return room.role === "host";
  return site === `academy:${room.academySlug}`;
}

async function endLiveConnections(userId, site, deps) {
  const rooms = (await deps.listOpenLiveRooms(userId)).filter((r) =>
    onSite(r, site),
  );
  const at = new Date(deps.now());
  for (const room of rooms) {
    try {
      await deps.provider().removeParticipant(room.roomName, userId);
    } catch (error) {
      console.error(
        "[auth] could not remove replaced session from live room:",
        error?.message,
      );
    }
    await deps.recordLeave({
      sessionId: room.sessionId,
      participantId: userId,
      at,
    });
  }
}

/**
 * Never throws: a sign-in that already succeeded is not failed over this. The result says
 * whether the claim was recorded and which session (if any) it replaced.
 */
export async function claimActiveSession(
  { userId, site, accessToken },
  deps = defaultDeps,
) {
  const sessionId = sessionIdFromAccessToken(accessToken);
  if (!sessionId) return { ok: false, reason: "no_session_id" };

  // Tried twice: a session left unclaimed while another is recorded would be turned away
  // by the proxy right after signing in.
  let replaced;
  for (let attempt = 1; ; attempt++) {
    try {
      replaced = await deps.claim({ userId, site, sessionId });
      break;
    } catch (error) {
      console.error("[auth] active session claim failed:", error?.message);
      if (attempt >= 2) return { ok: false, reason: "claim_failed" };
    }
  }

  if (replaced) {
    try {
      await endLiveConnections(userId, site, deps);
    } catch (error) {
      console.error(
        "[auth] ending replaced live connections failed:",
        error?.message,
      );
    }
  }
  return { ok: true, replaced: replaced ?? null };
}

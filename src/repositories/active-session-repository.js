import { createAdminClient } from "@/lib/supabase/admin";

/**
 * NFR04 data access. Service role only: sign-in runs before the new session's cookie is
 * readable in the same request, and replacing another session must not depend on RLS.
 */

/** Makes `sessionId` the active session for (user, site). Returns the replaced id or null. */
export async function claimSession({ userId, site, sessionId }) {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("claim_active_session", {
    p_user_id: userId,
    p_site: site,
    p_session_id: sessionId,
  });
  if (error) throw new Error(error.message);
  return data ?? null;
}

/** Live rooms the user is connected to right now (an open attendance row in a live session). */
export async function listOpenLiveRooms(userId) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("session_attendance")
    .select(
      "session_id, role, live_sessions!inner(room_name, status, courses!inner(academies!inner(url_slug)))",
    )
    .eq("participant_id", userId)
    .is("leave_time", null)
    .eq("live_sessions.status", "live");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    sessionId: row.session_id,
    roomName: row.live_sessions.room_name,
    role: row.role,
    academySlug: row.live_sessions.courses.academies.url_slug,
  }));
}

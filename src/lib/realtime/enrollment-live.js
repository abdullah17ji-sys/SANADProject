/**
 * Live enrollment changes for an instructor. The database broadcasts
 * { op, course_id } on a private topic per instructor whenever a student joins
 * or leaves one of their courses; only that instructor may listen
 * (supabase/migrations/20261022090000_enrollment_realtime.sql).
 */

export const instructorTopic = (userId) => `instructor:${userId}`;

/** Window event fired after a change, so the notifications bell reloads too. */
export const ENROLLMENT_EVENT = "sanad:enrollment";

/** Subscribes `client` (browser Supabase client); returns the cleanup function. */
export function subscribeToEnrollmentChanges(client, userId, onChange) {
  if (!userId) return () => {};
  let stopped = false;
  let channel = null;

  // Private channels authorise with the user's JWT, so hand it over first.
  // Live updates are a nicety: on failure the dashboard simply stays as loaded.
  client.realtime
    .setAuth()
    .then(() => {
      if (stopped) return;
      channel = client
        .channel(instructorTopic(userId), { config: { private: true } })
        .on("broadcast", { event: "enrollment" }, (msg) =>
          onChange(msg.payload),
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
            console.warn(`[live] enrollment updates unavailable: ${status}`);
        });
    })
    .catch((err) => console.warn("[live] realtime auth failed", err));

  return () => {
    stopped = true;
    if (channel) client.removeChannel(channel);
  };
}

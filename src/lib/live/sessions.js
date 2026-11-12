import { z } from "zod";

/**
 * Live session rules (FR29 – FR36, FR57, FR64). Pure: no I/O, unit-tested.
 */

export const LIVE_LIMITS = {
  title: 200,
  description: 2000,
  minDuration: 10,
  maxDuration: 480,
  // The host may open the room this long before the scheduled start.
  startEarlyMinutes: 30,
  // A live session may run this long past its end time; after that it is over.
  overrunMinutes: 15,
};

export const sessionInputSchema = z
  .object({
    title: z.string().trim().min(1).max(LIVE_LIMITS.title),
    description: z
      .string()
      .trim()
      .max(LIVE_LIMITS.description)
      .transform((s) => s || null)
      .nullable()
      .default(null),
    // ISO instants with offset, computed in the browser from the instructor's local date,
    // start time and end time.
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
  })
  .transform(({ endsAt, ...rest }, ctx) => {
    const minutes = Math.round(
      (Date.parse(endsAt) - Date.parse(rest.startsAt)) / 60_000,
    );
    if (minutes <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "end_before_start",
      });
      return z.NEVER;
    }
    if (
      minutes < LIVE_LIMITS.minDuration ||
      minutes > LIVE_LIMITS.maxDuration
    ) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "bad_length" });
      return z.NEVER;
    }
    return { ...rest, durationMinutes: minutes };
  });

/** The planned end of a session (ISO). */
export function sessionEnd(session) {
  return new Date(
    Date.parse(session.scheduledDate) + session.durationMinutes * 60_000,
  ).toISOString();
}

export function roomNameFor(sessionId) {
  return `sanad-${sessionId}`;
}

const minutes = (n) => n * 60_000;

/**
 * Where a session stands right now. Sessions keep to their scheduled times: the host can
 * open the room 30 minutes early, and a live session closes 15 minutes after its end time.
 *   cancelled | ended | live | upcoming (too early to open) | open (host may start now) | missed
 * @param {{ status: string, scheduledDate: string, durationMinutes: number,
 *   startedAt?: string | null }} session
 */
export function sessionPhase(session, now = Date.now()) {
  if (session.status === "cancelled") return "cancelled";
  if (session.status === "ended") return "ended";
  const start = Date.parse(session.scheduledDate);
  const end = start + minutes(session.durationMinutes);
  if (session.status === "live")
    return now > end + minutes(LIVE_LIMITS.overrunMinutes) ? "ended" : "live";
  if (now < start - minutes(LIVE_LIMITS.startEarlyMinutes)) return "upcoming";
  if (now < end) return "open";
  return "missed";
}

/** Merges overlapping [from, to] intervals (ms) and returns their total length in ms. */
export function coveredMs(intervals) {
  const sorted = intervals
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let cur = null;
  for (const [a, b] of sorted) {
    if (!cur || a > cur[1]) {
      if (cur) total += cur[1] - cur[0];
      cur = [a, b];
    } else cur[1] = Math.max(cur[1], b);
  }
  if (cur) total += cur[1] - cur[0];
  return total;
}

/**
 * FR36: attendance per participant from join / leave rows. Rejoining after a dropped
 * connection doesn't double-count (intervals are merged). An open row ends when the session
 * ended, or now.
 * @param {{ participantId: string, joinTime: string, leaveTime: string | null }[]} rows
 * @param {{ durationMinutes: number, startedAt?: string | null, endedAt?: string | null }} session
 * @returns {Map<string, { minutes: number, percent: number, firstJoin: string, joins: number }>}
 */
export function attendanceByParticipant(rows, session, now = Date.now()) {
  const until = session.endedAt ? Date.parse(session.endedAt) : now;
  const groups = new Map();
  for (const r of rows) {
    const list = groups.get(r.participantId) ?? [];
    list.push(r);
    groups.set(r.participantId, list);
  }
  const length = Math.max(1, session.durationMinutes);
  const out = new Map();
  for (const [id, list] of groups) {
    const ms = coveredMs(
      list.map((r) => [
        Date.parse(r.joinTime),
        r.leaveTime ? Date.parse(r.leaveTime) : until,
      ]),
    );
    const mins = Math.round(ms / 60_000);
    out.set(id, {
      minutes: mins,
      percent: Math.min(100, Math.round((mins / length) * 100)),
      firstJoin: list.map((r) => r.joinTime).sort()[0],
      joins: list.length,
    });
  }
  return out;
}

/** Counts as attended at half the planned length (used for "required" attendance). */
export const ATTENDED_PERCENT = 50;

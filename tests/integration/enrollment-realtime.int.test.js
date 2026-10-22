import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { createWorld } from "./helpers";

/**
 * Live teacher dashboard, against the real local Postgres + Realtime: a student
 * joining or leaving a course is broadcast on the owner's private channel only,
 * and no other user can listen to that channel.
 */
const local = inject("supabase");
const suite = local ? describe : describe.skip;

const TIMEOUT_MS = 10_000;

/** Joins `topic` as `client`; resolves with the final status and the received payloads. */
async function listen(client, topic) {
  await client.realtime.setAuth();
  const received = [];
  const channel = client.channel(topic, { config: { private: true } });
  channel.on("broadcast", { event: "enrollment" }, (msg) =>
    received.push(msg.payload),
  );
  const status = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve("TIMED_OUT"), TIMEOUT_MS);
    channel.subscribe((s) => {
      if (s === "SUBSCRIBED" || s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
        clearTimeout(timer);
        resolve(s);
      }
    });
  });
  return { channel, status, received };
}

async function waitFor(check) {
  const started = Date.now();
  while (Date.now() - started < TIMEOUT_MS) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

suite("enrollment realtime", () => {
  let w;
  let ownerX;
  let ownerY;
  let outsider;
  let topicX;
  let topicY;

  beforeAll(async () => {
    w = await createWorld(local);
    [ownerX, ownerY, outsider] = await Promise.all([
      w.signIn("owner-x"),
      w.signIn("owner-y"),
      w.signIn("outsider"),
    ]);
    topicX = `instructor:${w.users["owner-x"].id}`;
    topicY = `instructor:${w.users["owner-y"].id}`;
  });

  afterAll(async () => {
    for (const c of [ownerX, ownerY, outsider]) await c?.removeAllChannels();
    await w?.teardown();
  });

  it("refuses to let another user listen to an instructor's channel", async () => {
    const intruder = await listen(ownerY, topicX);
    expect(intruder.status).toBe("CHANNEL_ERROR");
    const student = await listen(outsider, topicX);
    expect(student.status).toBe("CHANNEL_ERROR");
  });

  it("tells only the course owner when a student joins and leaves", async () => {
    const mine = await listen(ownerX, topicX);
    const other = await listen(ownerY, topicY);
    expect(mine.status).toBe("SUBSCRIBED");
    expect(other.status).toBe("SUBSCRIBED");

    const studentId = w.users["outsider"].id;
    const { error: joinError } = await outsider
      .from("enrollments")
      .insert({ student_id: studentId, course_id: w.courseX.id });
    expect(joinError).toBe(null);
    expect(
      await waitFor(() => mine.received.some((p) => p.op === "INSERT")),
    ).toBe(true);

    const { error: leaveError } = await outsider
      .from("enrollments")
      .delete()
      .eq("student_id", studentId)
      .eq("course_id", w.courseX.id);
    expect(leaveError).toBe(null);
    expect(
      await waitFor(() => mine.received.some((p) => p.op === "DELETE")),
    ).toBe(true);

    // Realtime adds its own message `id`; ours is just { op, course_id }.
    expect(
      mine.received.map(({ op, course_id }) => ({ op, course_id })),
    ).toEqual([
      { op: "INSERT", course_id: w.courseX.id },
      { op: "DELETE", course_id: w.courseX.id },
    ]);
    // No student details travel on the wire, and the other instructor heard nothing.
    for (const p of mine.received)
      expect(JSON.stringify(p)).not.toContain(studentId);
    expect(other.received).toEqual([]);
  });
});

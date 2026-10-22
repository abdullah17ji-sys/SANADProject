import { describe, it, expect, vi } from "vitest";
import {
  instructorTopic,
  subscribeToEnrollmentChanges,
} from "@/lib/realtime/enrollment-live";

const ME = "11111111-1111-4111-8111-111111111111";

function fakeClient() {
  const channel = {
    on: vi.fn(() => channel),
    subscribe: vi.fn(() => channel),
  };
  const client = {
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(),
    realtime: { setAuth: vi.fn(async () => {}) },
  };
  return { client, channel };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("instructor live channel", () => {
  it("names one private topic per instructor", () => {
    expect(instructorTopic(ME)).toBe(`instructor:${ME}`);
  });

  it("authenticates, then listens to enrollment broadcasts on the private topic", async () => {
    const { client, channel } = fakeClient();
    subscribeToEnrollmentChanges(client, ME, () => {});
    await flush();
    expect(client.realtime.setAuth).toHaveBeenCalled();
    expect(client.channel).toHaveBeenCalledWith(`instructor:${ME}`, {
      config: { private: true },
    });
    expect(channel.on).toHaveBeenCalledWith(
      "broadcast",
      { event: "enrollment" },
      expect.any(Function),
    );
    expect(channel.subscribe).toHaveBeenCalled();
  });

  it("hands each change's payload to the callback", async () => {
    const { client, channel } = fakeClient();
    const onChange = vi.fn();
    subscribeToEnrollmentChanges(client, ME, onChange);
    await flush();
    const handler = channel.on.mock.calls[0][2];
    handler({ payload: { op: "INSERT", course_id: "c1" } });
    expect(onChange).toHaveBeenCalledWith({ op: "INSERT", course_id: "c1" });
  });

  it("removes the channel on cleanup", async () => {
    const { client, channel } = fakeClient();
    const stop = subscribeToEnrollmentChanges(client, ME, () => {});
    await flush();
    stop();
    expect(client.removeChannel).toHaveBeenCalledWith(channel);
  });

  it("never opens a channel when cleaned up before auth finished (fast unmount)", async () => {
    const { client } = fakeClient();
    const stop = subscribeToEnrollmentChanges(client, ME, () => {});
    stop();
    await flush();
    expect(client.channel).not.toHaveBeenCalled();
    expect(client.removeChannel).not.toHaveBeenCalled();
  });

  it("does nothing without a user", async () => {
    const { client } = fakeClient();
    const stop = subscribeToEnrollmentChanges(client, null, () => {});
    await flush();
    stop();
    expect(client.realtime.setAuth).not.toHaveBeenCalled();
    expect(client.channel).not.toHaveBeenCalled();
  });
});

import { describe, it, expect, vi } from "vitest";
import { claimActiveSession } from "@/services/active-session-service";

const USER = "user-1";
const SESSION_NEW = "11111111-1111-4111-8111-111111111111";
const SESSION_OLD = "22222222-2222-4222-8222-222222222222";

function token(payload) {
  const part = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${part({ alg: "HS256" })}.${part(payload)}.sig`;
}

function makeDeps(overrides = {}) {
  const provider = { removeParticipant: vi.fn(async () => {}) };
  return {
    claim: vi.fn(async () => null),
    listOpenLiveRooms: vi.fn(async () => []),
    recordLeave: vi.fn(async () => ({ ok: true })),
    provider: () => provider,
    now: () => Date.parse("2026-11-18T10:00:00Z"),
    providerMock: provider,
    ...overrides,
  };
}

const accessToken = token({ session_id: SESSION_NEW });

describe("claimActiveSession", () => {
  it("records the new session as the active one for the site", async () => {
    const deps = makeDeps();
    const res = await claimActiveSession(
      { userId: USER, site: "platform", accessToken },
      deps,
    );
    expect(deps.claim).toHaveBeenCalledWith({
      userId: USER,
      site: "platform",
      sessionId: SESSION_NEW,
    });
    expect(res).toEqual({ ok: true, replaced: null });
    expect(deps.listOpenLiveRooms).not.toHaveBeenCalled();
  });

  it("removes the user from live calls on the same academy site when a session is replaced", async () => {
    const deps = makeDeps({
      claim: vi.fn(async () => SESSION_OLD),
      listOpenLiveRooms: vi.fn(async () => [
        {
          sessionId: "s1",
          roomName: "sanad-s1",
          role: "student",
          academySlug: "math",
        },
        {
          sessionId: "s2",
          roomName: "sanad-s2",
          role: "student",
          academySlug: "art",
        },
      ]),
    });
    const res = await claimActiveSession(
      { userId: USER, site: "academy:math", accessToken },
      deps,
    );
    expect(res).toEqual({ ok: true, replaced: SESSION_OLD });
    expect(deps.listOpenLiveRooms).toHaveBeenCalledWith(USER);
    expect(deps.providerMock.removeParticipant).toHaveBeenCalledTimes(1);
    expect(deps.providerMock.removeParticipant).toHaveBeenCalledWith(
      "sanad-s1",
      USER,
    );
    expect(deps.recordLeave).toHaveBeenCalledTimes(1);
    expect(deps.recordLeave).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "s1", participantId: USER }),
    );
  });

  it("on SANAD itself, only ends the calls the user is hosting", async () => {
    const deps = makeDeps({
      claim: vi.fn(async () => SESSION_OLD),
      listOpenLiveRooms: vi.fn(async () => [
        {
          sessionId: "s1",
          roomName: "sanad-s1",
          role: "host",
          academySlug: "math",
        },
        {
          sessionId: "s2",
          roomName: "sanad-s2",
          role: "student",
          academySlug: "art",
        },
      ]),
    });
    await claimActiveSession(
      { userId: USER, site: "platform", accessToken },
      deps,
    );
    expect(deps.providerMock.removeParticipant).toHaveBeenCalledTimes(1);
    expect(deps.providerMock.removeParticipant).toHaveBeenCalledWith(
      "sanad-s1",
      USER,
    );
  });

  it("still closes attendance when the live provider fails", async () => {
    const provider = {
      removeParticipant: vi.fn(async () => {
        throw new Error("livekit down");
      }),
    };
    const deps = makeDeps({
      claim: vi.fn(async () => SESSION_OLD),
      listOpenLiveRooms: vi.fn(async () => [
        {
          sessionId: "s1",
          roomName: "sanad-s1",
          role: "host",
          academySlug: "math",
        },
      ]),
      provider: () => provider,
    });
    const res = await claimActiveSession(
      { userId: USER, site: "platform", accessToken },
      deps,
    );
    expect(res.ok).toBe(true);
    expect(deps.recordLeave).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the token has no session id", async () => {
    const deps = makeDeps();
    const res = await claimActiveSession(
      { userId: USER, site: "platform", accessToken: "garbage" },
      deps,
    );
    expect(res).toEqual({ ok: false, reason: "no_session_id" });
    expect(deps.claim).not.toHaveBeenCalled();
  });

  it("retries a claim that failed once", async () => {
    const deps = makeDeps({
      claim: vi
        .fn()
        .mockRejectedValueOnce(new Error("blip"))
        .mockResolvedValueOnce(null),
    });
    const res = await claimActiveSession(
      { userId: USER, site: "platform", accessToken },
      deps,
    );
    expect(res).toEqual({ ok: true, replaced: null });
    expect(deps.claim).toHaveBeenCalledTimes(2);
  });

  it("never throws: a failed claim is reported, not raised", async () => {
    const deps = makeDeps({
      claim: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    const res = await claimActiveSession(
      { userId: USER, site: "platform", accessToken },
      deps,
    );
    expect(res).toEqual({ ok: false, reason: "claim_failed" });
  });
});

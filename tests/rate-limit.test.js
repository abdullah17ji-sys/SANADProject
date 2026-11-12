import { describe, it, expect, beforeEach } from "vitest";
import {
  LIMITS,
  checkSendAllowed,
  recordSend,
  checkVerifyAllowed,
  recordFailedVerify,
  consumeChallenge,
  __resetRateLimits,
} from "@/lib/auth/rate-limit";

const C = "e:user@example.com";
const IP = "ip:1.2.3.4";

beforeEach(() => __resetRateLimits());

describe("resend cooldown", () => {
  it("blocks an immediate resend and allows one after the cooldown", () => {
    const t0 = 1_000_000;
    expect(checkSendAllowed(C, IP, t0).ok).toBe(true);
    recordSend(C, IP, t0);

    const tooSoon = checkSendAllowed(C, IP, t0 + 5_000);
    expect(tooSoon.ok).toBe(false);
    expect(tooSoon.reason).toBe("cooldown");
    expect(tooSoon.retryAfterMs).toBeGreaterThan(0);

    expect(checkSendAllowed(C, IP, t0 + LIMITS.RESEND_COOLDOWN_MS + 1).ok).toBe(
      true,
    );
  });
});

describe("send quotas", () => {
  it("caps sends per contact within the window", () => {
    let now = 1_000_000;
    for (let i = 0; i < LIMITS.MAX_SENDS_PER_CONTACT; i += 1) {
      expect(checkSendAllowed(C, IP, now).ok, `send ${i}`).toBe(true);
      recordSend(C, IP, now);
      now += LIMITS.RESEND_COOLDOWN_MS + 1;
    }
    const blocked = checkSendAllowed(C, IP, now);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBe("contact_quota");
  });

  it("caps sends per IP across different contacts (credit-burn defence)", () => {
    let now = 1_000_000;
    for (let i = 0; i < LIMITS.MAX_SENDS_PER_IP; i += 1) {
      const contact = `e:user${i}@example.com`;
      expect(checkSendAllowed(contact, IP, now).ok, `send ${i}`).toBe(true);
      recordSend(contact, IP, now);
      now += 1000;
    }
    const blocked = checkSendAllowed("e:fresh@example.com", IP, now);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBe("ip_quota");
  });
});

describe("verification challenge", () => {
  it("refuses verification when no code was ever requested", () => {
    const gate = checkVerifyAllowed(C, IP, 1_000_000);
    expect(gate.ok).toBe(false);
    expect(gate.reason).toBe("no_challenge");
  });

  it("expires the challenge at our own TTL ceiling", () => {
    const t0 = 1_000_000;
    recordSend(C, IP, t0);
    expect(checkVerifyAllowed(C, IP, t0 + 1000).ok).toBe(true);

    const expired = checkVerifyAllowed(C, IP, t0 + LIMITS.OTP_TTL_MS + 1);
    expect(expired.ok).toBe(false);
    expect(expired.reason).toBe("expired");
  });

  it("locks out after too many wrong guesses", () => {
    const t0 = 1_000_000;
    recordSend(C, IP, t0);
    for (let i = 0; i < LIMITS.MAX_ATTEMPTS; i += 1) {
      expect(checkVerifyAllowed(C, IP, t0 + 1000).ok, `attempt ${i}`).toBe(
        true,
      );
      recordFailedVerify(C, IP, t0 + 1000);
    }
    const blocked = checkVerifyAllowed(C, IP, t0 + 1000);
    expect(blocked.ok).toBe(false);
    // The challenge is burned outright, so it reads as "no challenge".
    expect(["too_many_attempts", "no_challenge"]).toContain(blocked.reason);
  });

  it("consumes the challenge on success so the code cannot be replayed", () => {
    const t0 = 1_000_000;
    recordSend(C, IP, t0);
    expect(checkVerifyAllowed(C, IP, t0 + 1000).ok).toBe(true);

    consumeChallenge(C, IP, t0 + 1000);

    const replay = checkVerifyAllowed(C, IP, t0 + 2000);
    expect(replay.ok).toBe(false);
    expect(replay.reason).toBe("no_challenge");
  });

  it("supersedes an older code when a new one is requested", () => {
    const t0 = 1_000_000;
    recordSend(C, IP, t0);
    recordFailedVerify(C, IP, t0 + 1000);
    recordFailedVerify(C, IP, t0 + 2000);

    // A resend opens a fresh challenge and resets the attempt counter.
    const t1 = t0 + LIMITS.RESEND_COOLDOWN_MS + 1;
    recordSend(C, IP, t1);

    for (let i = 0; i < LIMITS.MAX_ATTEMPTS; i += 1) {
      expect(checkVerifyAllowed(C, IP, t1 + 100).ok, `attempt ${i}`).toBe(true);
      recordFailedVerify(C, IP, t1 + 100);
    }
  });

  it("caps verification attempts per IP", () => {
    let now = 1_000_000;
    for (let i = 0; i < LIMITS.MAX_VERIFIES_PER_IP; i += 1) {
      const contact = `e:user${i}@example.com`;
      recordSend(contact, IP, now);
      recordFailedVerify(contact, IP, now);
      now += 10;
    }
    recordSend("e:last@example.com", IP, now);
    const blocked = checkVerifyAllowed("e:last@example.com", IP, now);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBe("ip_quota");
  });
});

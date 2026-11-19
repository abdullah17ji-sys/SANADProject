import { describe, it, expect, vi } from "vitest";
import {
  siteKey,
  siteKeyFromHeaders,
  sessionIdFromAccessToken,
  sessionIsCurrent,
} from "@/lib/auth/active-session";

const SESSION_A = "11111111-1111-4111-8111-111111111111";
const SESSION_B = "22222222-2222-4222-8222-222222222222";

/** An unsigned JWT-shaped token; only the payload matters here. */
function token(payload) {
  const part = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${part({ alg: "HS256" })}.${part(payload)}.sig`;
}

function headers(map) {
  return { get: (name) => map[name.toLowerCase()] ?? null };
}

/** A Supabase client whose active_sessions lookup (the caller's own rows) returns `result`. */
function clientReturning(result) {
  const select = vi.fn(async () => result);
  const from = vi.fn(() => ({ select }));
  return { client: { from }, from, select };
}

describe("siteKey", () => {
  it("names SANAD itself 'platform'", () => {
    expect(siteKey(null)).toBe("platform");
    expect(siteKey(undefined)).toBe("platform");
  });

  it("names an academy site after its slug", () => {
    expect(siteKey("math-101")).toBe("academy:math-101");
  });
});

describe("siteKeyFromHeaders", () => {
  it("reads the academy from <slug>.<root> on any port", () => {
    const h = headers({ host: "math.localhost:6060" });
    expect(siteKeyFromHeaders(h, "localhost")).toBe("academy:math");
  });

  it("is 'platform' on the root domain", () => {
    expect(
      siteKeyFromHeaders(headers({ host: "localhost:6060" }), "localhost"),
    ).toBe("platform");
  });

  it("is 'platform' when no root domain is configured", () => {
    expect(siteKeyFromHeaders(headers({ host: "math.localhost" }), "")).toBe(
      "platform",
    );
  });
});

describe("sessionIdFromAccessToken", () => {
  it("returns the session_id claim", () => {
    expect(sessionIdFromAccessToken(token({ session_id: SESSION_A }))).toBe(
      SESSION_A,
    );
  });

  it("returns null for a missing or malformed claim", () => {
    expect(sessionIdFromAccessToken(token({ sub: "x" }))).toBeNull();
    expect(
      sessionIdFromAccessToken(token({ session_id: "not-a-uuid" })),
    ).toBeNull();
  });

  it("returns null for anything that is not a JWT", () => {
    for (const bad of [null, undefined, "", "abc", "a.b", "a.!!!.c", 42]) {
      expect(sessionIdFromAccessToken(bad)).toBeNull();
    }
  });
});

describe("sessionIsCurrent", () => {
  it("accepts the session recorded as active for this site", async () => {
    const { client } = clientReturning({
      data: [{ site: "platform", session_id: SESSION_A }],
      error: null,
    });
    await expect(
      sessionIsCurrent(client, token({ session_id: SESSION_A })),
    ).resolves.toBe(true);
  });

  it("rejects a session that a newer sign-in replaced", async () => {
    const { client } = clientReturning({
      data: [{ site: "platform", session_id: SESSION_B }],
      error: null,
    });
    await expect(
      sessionIsCurrent(client, token({ session_id: SESSION_A })),
    ).resolves.toBe(false);
  });

  it("can't be dodged by naming another site (spoofed forwarded host)", async () => {
    const { client } = clientReturning({
      data: [{ site: "platform", session_id: SESSION_B }],
      error: null,
    });
    await expect(
      sessionIsCurrent(client, token({ session_id: SESSION_A })),
    ).resolves.toBe(false);
  });

  it("accepts a session when nothing is recorded yet (signed in before this feature)", async () => {
    const { client } = clientReturning({ data: [], error: null });
    await expect(
      sessionIsCurrent(client, token({ session_id: SESSION_A })),
    ).resolves.toBe(true);
  });

  it("fails open on a lookup error rather than locking everyone out", async () => {
    const { client } = clientReturning({
      data: null,
      error: { message: "down" },
    });
    await expect(
      sessionIsCurrent(client, token({ session_id: SESSION_A })),
    ).resolves.toBe(true);
  });

  it("does not query when the token carries no session id", async () => {
    const { client, from } = clientReturning({ data: null, error: null });
    await expect(sessionIsCurrent(client, "garbage")).resolves.toBe(true);
    expect(from).not.toHaveBeenCalled();
  });
});

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { sendOtp, verifyOtp, AuthenticaError } from "@/lib/authentica/client";

function mockFetch(status, body) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

beforeEach(() => {
  process.env.AUTHENTICA_API_KEY = "test-key";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("verifyOtp — fail-closed parsing", () => {
  it("accepts only an explicit positive flag", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { status: true, message: "ok" }));
    await expect(
      verifyOtp({ channel: "email", email: "a@b.com", otp: "123456" }),
    ).resolves.toBe(true);
  });

  it("rejects the observed wrong-code response (422 status:false)", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch(422, { status: false, message: "Failed to verify OTP" }),
    );
    await expect(
      verifyOtp({ channel: "email", email: "a@b.com", otp: "000000" }),
    ).resolves.toBe(false);
  });

  it("rejects ambiguous 200s that carry no positive flag", async () => {
    // The single most dangerous case: a 200 with an unrecognised body must NOT
    // be read as success, or an API change becomes an auth bypass.
    for (const body of [
      {},
      null,
      { message: "ok" },
      { data: {} },
      { status: "true" },
      { verified: "yes" },
      [],
    ]) {
      vi.stubGlobal("fetch", mockFetch(200, body));
      await expect(
        verifyOtp({ channel: "email", email: "a@b.com", otp: "123456" }),
        JSON.stringify(body),
      ).resolves.toBe(false);
    }
  });

  it("rejects when a negative flag is present even alongside a positive one", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { status: true, verified: false }));
    await expect(
      verifyOtp({ channel: "email", email: "a@b.com", otp: "1" }),
    ).resolves.toBe(false);
  });

  it("throws rather than returning false when the provider is down", async () => {
    // A 5xx must not be reported as "wrong code" — the caller has to be able
    // to tell an outage from a failed guess.
    vi.stubGlobal("fetch", mockFetch(500, { message: "boom" }));
    await expect(
      verifyOtp({ channel: "email", email: "a@b.com", otp: "1" }),
    ).rejects.toBeInstanceOf(AuthenticaError);
  });

  it("throws a config error on a rejected API key", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch(401, { errors: [{ message: "Unauthorized" }] }),
    );
    await expect(
      verifyOtp({ channel: "email", email: "a@b.com", otp: "1" }),
    ).rejects.toMatchObject({ kind: "config" });
  });

  it("surfaces network failure as an error, never as success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNRESET")));
    await expect(
      verifyOtp({ channel: "email", email: "a@b.com", otp: "1" }),
    ).rejects.toMatchObject({ kind: "network" });
  });

  it("surfaces a timeout as an error", async () => {
    const abortErr = new Error("aborted");
    abortErr.name = "AbortError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(abortErr));
    await expect(
      verifyOtp({ channel: "email", email: "a@b.com", otp: "1" }),
    ).rejects.toMatchObject({ kind: "timeout" });
  });

  it("throws when the API key is missing rather than silently skipping auth", async () => {
    delete process.env.AUTHENTICA_API_KEY;
    vi.stubGlobal("fetch", mockFetch(200, { status: true }));
    await expect(
      verifyOtp({ channel: "email", email: "a@b.com", otp: "1" }),
    ).rejects.toMatchObject({ kind: "config" });
  });
});

describe("sendOtp", () => {
  it("sends the email payload shape the API documents", async () => {
    const f = mockFetch(200, { success: true });
    vi.stubGlobal("fetch", f);
    await sendOtp({ channel: "email", email: "a@b.com" });

    const [url, init] = f.mock.calls[0];
    expect(url).toContain("/send-otp");
    expect(JSON.parse(init.body)).toMatchObject({
      method: "email",
      email: "a@b.com",
    });
    expect(init.headers["X-Authorization"]).toBe("test-key");
  });

  it("maps the whatsapp channel to a phone payload", async () => {
    const f = mockFetch(200, { success: true });
    vi.stubGlobal("fetch", f);
    await sendOtp({ channel: "whatsapp", phone: "+966512345678" });

    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body).toMatchObject({ method: "whatsapp", phone: "+966512345678" });
    expect(body.email).toBeUndefined();
  });

  it("never leaks the API key into the request body", async () => {
    const f = mockFetch(200, { success: true });
    vi.stubGlobal("fetch", f);
    await sendOtp({ channel: "email", email: "a@b.com" });
    expect(f.mock.calls[0][1].body).not.toContain("test-key");
  });

  it("throws on a failed send so the quota is not consumed", async () => {
    vi.stubGlobal("fetch", mockFetch(422, { status: false, message: "bad" }));
    await expect(
      sendOtp({ channel: "email", email: "a@b.com" }),
    ).rejects.toBeInstanceOf(AuthenticaError);
  });

  it("classifies 429 as rejected, not as a generic outage", async () => {
    vi.stubGlobal("fetch", mockFetch(429, { message: "slow down" }));
    await expect(
      sendOtp({ channel: "email", email: "a@b.com" }),
    ).rejects.toMatchObject({ kind: "rejected" });
  });
});

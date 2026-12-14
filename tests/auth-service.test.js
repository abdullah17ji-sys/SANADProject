import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@/lib/authentica/client", () => ({
  sendOtp: vi.fn(),
  verifyOtp: vi.fn(),
}));
vi.mock("@/lib/supabase/identity", () => ({
  ensureUserForContact: vi.fn(),
  getUserMetadata: vi.fn(async () => ({})),
  mergeUserMetadata: vi.fn(async () => true),
  IdentityError: class extends Error {},
}));
vi.mock("@/lib/supabase/session", () => ({
  mintSession: vi.fn(),
  SessionMintError: class extends Error {},
}));
vi.mock("@/repositories/profile-repository", () => ({
  ensureProfile: vi.fn(),
  needsOnboarding: vi.fn(),
  normalizeIntent: (v) => (["student", "instructor"].includes(v) ? v : null),
}));
vi.mock("@/lib/supabase/admin", () => ({
  isAdminConfigured: vi.fn(() => true),
}));
vi.mock("@/services/active-session-service", () => ({
  claimActiveSession: vi.fn(async () => ({ ok: true, replaced: null })),
}));

import * as authentica from "@/lib/authentica/client";
import {
  ensureUserForContact,
  getUserMetadata,
  mergeUserMetadata,
} from "@/lib/supabase/identity";
import { mintSession } from "@/lib/supabase/session";
import {
  ensureProfile,
  needsOnboarding,
} from "@/repositories/profile-repository";
import { isAdminConfigured } from "@/lib/supabase/admin";
import { claimActiveSession } from "@/services/active-session-service";
import {
  requestOtp,
  verifyOtpAndSignIn,
  AuthResult,
} from "@/services/auth-service";
import { __resetRateLimits } from "@/lib/auth/rate-limit";

const IP = "1.1.1.1";

beforeEach(() => {
  __resetRateLimits();
  vi.clearAllMocks();
  isAdminConfigured.mockReturnValue(true);
  authentica.sendOtp.mockResolvedValue(true);
  authentica.verifyOtp.mockResolvedValue(true);
  ensureUserForContact.mockResolvedValue({ userId: "user-1", created: false });
  mintSession.mockResolvedValue({ accessToken: "new-access-token" });
  claimActiveSession.mockResolvedValue({ ok: true, replaced: null });
  ensureProfile.mockResolvedValue({
    ok: true,
    created: false,
    profile: { name: "Ahmed" },
  });
  needsOnboarding.mockReturnValue(false);
  getUserMetadata.mockResolvedValue({});
});

describe("requestOtp — validation", () => {
  it("rejects invalid contacts before calling the provider", async () => {
    for (const [contact, channel] of [
      ["not-an-email", "email"],
      ["0412345678", "whatsapp"],
      ["", "email"],
      ["a@b.com", "sms"],
    ]) {
      const res = await requestOtp({ contact, channel, ip: IP });
      expect(res.result).toBe(AuthResult.INVALID_CONTACT);
    }
    expect(authentica.sendOtp).not.toHaveBeenCalled();
  });

  it("passes the canonical E.164 phone to Authentica, not the raw input", async () => {
    await requestOtp({ contact: "05 1234-5678", channel: "whatsapp", ip: IP });
    expect(authentica.sendOtp).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "whatsapp", phone: "+966512345678" }),
    );
  });

  it("lowercases the email before sending", async () => {
    await requestOtp({
      contact: "  User@Example.COM ",
      channel: "email",
      ip: IP,
    });
    expect(authentica.sendOtp).toHaveBeenCalledWith(
      expect.objectContaining({ email: "user@example.com" }),
    );
  });
});

describe("requestOtp — failure handling", () => {
  it("reports a provider outage without consuming the user quota", async () => {
    const err = new Error("down");
    err.kind = "network";
    authentica.sendOtp.mockRejectedValueOnce(err);

    const first = await requestOtp({
      contact: "a@b.com",
      channel: "email",
      ip: IP,
    });
    expect(first.result).toBe(AuthResult.PROVIDER_DOWN);

    // The failed attempt must not have started the cooldown.
    authentica.sendOtp.mockResolvedValueOnce(true);
    const second = await requestOtp({
      contact: "a@b.com",
      channel: "email",
      ip: IP,
    });
    expect(second.result).toBe(AuthResult.OK);
  });

  it("distinguishes a misconfigured key from an outage", async () => {
    const err = new Error("bad key");
    err.kind = "config";
    authentica.sendOtp.mockRejectedValueOnce(err);
    const res = await requestOtp({
      contact: "a@b.com",
      channel: "email",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.NOT_CONFIGURED);
  });

  it("throttles a rapid resend", async () => {
    await requestOtp({ contact: "a@b.com", channel: "email", ip: IP });
    const again = await requestOtp({
      contact: "a@b.com",
      channel: "email",
      ip: IP,
    });
    expect(again.result).toBe(AuthResult.RATE_LIMITED);
    expect(authentica.sendOtp).toHaveBeenCalledTimes(1);
  });

  it("treats differently-formatted versions of one number as the same contact", async () => {
    await requestOtp({ contact: "0512345678", channel: "whatsapp", ip: IP });
    const again = await requestOtp({
      contact: "+966512345678",
      channel: "whatsapp",
      ip: IP,
    });
    expect(again.result).toBe(AuthResult.RATE_LIMITED);
  });
});

describe("verifyOtpAndSignIn", () => {
  async function primed(contact = "a@b.com", channel = "email") {
    await requestOtp({ contact, channel, ip: IP });
  }

  it("makes the new session the only active one on its site (NFR04)", async () => {
    await primed();
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
      site: "academy:math",
    });
    expect(res.result).toBe(AuthResult.OK);
    expect(claimActiveSession).toHaveBeenCalledWith({
      userId: "user-1",
      site: "academy:math",
      accessToken: "new-access-token",
    });
  });

  it("claims the SANAD site when no site is given", async () => {
    await primed();
    await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(claimActiveSession).toHaveBeenCalledWith(
      expect.objectContaining({ site: "platform" }),
    );
  });

  it("does not fail a sign-in when the session claim fails", async () => {
    await primed();
    claimActiveSession.mockResolvedValueOnce({
      ok: false,
      reason: "claim_failed",
    });
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.OK);
  });

  it("rejects malformed codes without calling the provider", async () => {
    await primed();
    for (const otp of ["", "abc", "12", "1234567890", null, undefined]) {
      const res = await verifyOtpAndSignIn({
        contact: "a@b.com",
        channel: "email",
        otp,
        ip: IP,
      });
      expect(res.result).toBe(AuthResult.INVALID_CODE);
    }
    expect(authentica.verifyOtp).not.toHaveBeenCalled();
  });

  it("refuses verification when no code was ever requested", async () => {
    const res = await verifyOtpAndSignIn({
      contact: "nobody@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.EXPIRED);
    expect(authentica.verifyOtp).not.toHaveBeenCalled();
  });

  it("signs in on a valid code", async () => {
    await primed();
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.OK);
    expect(mintSession).toHaveBeenCalledTimes(1);
  });

  it("blocks replay of an already-used code", async () => {
    await primed();
    const first = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(first.result).toBe(AuthResult.OK);

    const replay = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(replay.result).toBe(AuthResult.EXPIRED);
    expect(mintSession).toHaveBeenCalledTimes(1);
  });

  it("never treats a provider outage as a successful verification", async () => {
    await primed();
    const err = new Error("boom");
    err.kind = "upstream";
    authentica.verifyOtp.mockRejectedValueOnce(err);

    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.PROVIDER_DOWN);
    expect(ensureUserForContact).not.toHaveBeenCalled();
    expect(mintSession).not.toHaveBeenCalled();
  });

  it("creates no session when Authentica rejects the code", async () => {
    await primed();
    authentica.verifyOtp.mockResolvedValueOnce(false);
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "999999",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.INVALID_CODE);
    expect(ensureUserForContact).not.toHaveBeenCalled();
  });

  it("does not sign in when Supabase fails after Authentica succeeded", async () => {
    await primed();
    ensureUserForContact.mockRejectedValueOnce(
      Object.assign(new Error("db"), { code: "lookup_failed" }),
    );
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.PROVIDER_DOWN);
    expect(mintSession).not.toHaveBeenCalled();
  });

  it("surfaces a missing migration as configuration, not a transient fault", async () => {
    await primed();
    ensureUserForContact.mockRejectedValueOnce(
      Object.assign(new Error("fn"), { code: "missing_migration" }),
    );
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.NOT_CONFIGURED);
  });

  it("fails closed when the service-role key is absent", async () => {
    await primed();
    isAdminConfigured.mockReturnValue(false);
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.NOT_CONFIGURED);
    expect(ensureUserForContact).not.toHaveBeenCalled();
  });

  it("still signs in when profile repair fails, but routes to onboarding", async () => {
    await primed();
    ensureProfile.mockResolvedValueOnce({
      ok: false,
      created: false,
      profile: null,
    });
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });
    expect(res.result).toBe(AuthResult.OK);
    expect(res.needsOnboarding).toBe(true);
  });

  it("returns an identical shape for new and returning accounts (no enumeration)", async () => {
    await primed("new@b.com");
    ensureUserForContact.mockResolvedValueOnce({
      userId: "u-new",
      created: true,
    });
    needsOnboarding.mockReturnValue(false);
    const fresh = await verifyOtpAndSignIn({
      contact: "new@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });

    __resetRateLimits();
    await primed("old@b.com");
    ensureUserForContact.mockResolvedValueOnce({
      userId: "u-old",
      created: false,
    });
    const returning = await verifyOtpAndSignIn({
      contact: "old@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
    });

    expect(fresh.result).toBe(returning.result);
    expect(fresh.needsOnboarding).toBe(returning.needsOnboarding);
  });

  it("resolves equivalent phone formats to one identity at sign-in", async () => {
    await requestOtp({ contact: "0512345678", channel: "whatsapp", ip: IP });
    await verifyOtpAndSignIn({
      contact: "+966 512 345 678",
      channel: "whatsapp",
      otp: "123456",
      ip: IP,
    });
    expect(ensureUserForContact).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "whatsapp", phone: "+966512345678" }),
    );
  });
});

describe("sign-up intent from the entry point", () => {
  async function signIn(role) {
    await requestOtp({ contact: "a@b.com", channel: "email", ip: IP });
    return verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
      role,
      // An academy site, where no door means no label is written.
      site: "academy:math",
    });
  }

  it("records the door the user came through", async () => {
    const res = await signIn("instructor");
    expect(res.result).toBe(AuthResult.OK);
    expect(mergeUserMetadata).toHaveBeenCalledWith(
      "user-1",
      { signup_intent: "instructor" },
      expect.anything(),
    );
  });

  it("never persists a role the client made up", async () => {
    for (const bogus of ["admin", "owner", "INSTRUCTOR", "", null, 7]) {
      __resetRateLimits();
      vi.clearAllMocks();
      ensureUserForContact.mockResolvedValue({
        userId: "user-1",
        created: false,
      });
      getUserMetadata.mockResolvedValue({});
      ensureProfile.mockResolvedValue({
        ok: true,
        created: false,
        profile: { name: "A" },
      });
      needsOnboarding.mockReturnValue(false);

      const res = await signIn(bogus);
      expect(res.result, JSON.stringify(bogus)).toBe(AuthResult.OK);
      expect(mergeUserMetadata, JSON.stringify(bogus)).not.toHaveBeenCalled();
    }
  });

  it("skips the write when the intent is already what it should be", async () => {
    getUserMetadata.mockResolvedValue({ signup_intent: "student" });
    await signIn("student");
    expect(mergeUserMetadata).not.toHaveBeenCalled();
  });

  it("signs in normally when no role is supplied at all", async () => {
    const res = await signIn(undefined);
    expect(res.result).toBe(AuthResult.OK);
    expect(mergeUserMetadata).not.toHaveBeenCalled();
  });

  it("does not fail the sign-in when the label write fails", async () => {
    mergeUserMetadata.mockResolvedValueOnce(false);
    const res = await signIn("instructor");
    expect(res.result).toBe(AuthResult.OK);
  });
});

describe("verifyOtpAndSignIn — sign-up intent", () => {
  async function signIn(extra) {
    await requestOtp({ contact: "a@b.com", channel: "email", ip: IP });
    return verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
      ...extra,
    });
  }

  it("makes an account registered directly on SANAD an instructor", async () => {
    await signIn({ role: null, site: "platform" });
    expect(mergeUserMetadata).toHaveBeenCalledWith(
      "user-1",
      { signup_intent: "instructor" },
      expect.anything(),
    );
  });

  it("keeps an existing student a student when they sign in on SANAD", async () => {
    getUserMetadata.mockResolvedValue({ signup_intent: "student" });
    await signIn({ role: null, site: "platform" });
    expect(mergeUserMetadata).not.toHaveBeenCalled();
  });

  it("does not make an academy-site sign-in an instructor", async () => {
    await signIn({ role: null, site: "academy:math" });
    expect(mergeUserMetadata).not.toHaveBeenCalled();
  });
});

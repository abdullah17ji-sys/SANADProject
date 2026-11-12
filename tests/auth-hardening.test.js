import { describe, it, expect, beforeEach, vi } from "vitest";
import { normalizeEmail } from "@/lib/auth/contact";

/* ---------- AUTH-118 / AUTH-119: the client cannot influence identity ------ */

vi.mock("@/lib/authentica/client", () => ({
  sendOtp: vi.fn(),
  verifyOtp: vi.fn(),
}));
vi.mock("@/lib/supabase/identity", () => ({
  ensureUserForContact: vi.fn(),
  getUserMetadata: vi.fn(async () => ({})),
  mergeUserMetadata: vi.fn(async () => true),
}));
vi.mock("@/lib/supabase/session", () => ({ mintSession: vi.fn() }));
vi.mock("@/repositories/profile-repository", () => ({
  ensureProfile: vi.fn(),
  needsOnboarding: vi.fn(),
  updateOwnName: vi.fn(),
  normalizeIntent: (v) => (["student", "instructor"].includes(v) ? v : null),
}));
vi.mock("@/lib/supabase/admin", () => ({
  isAdminConfigured: vi.fn(() => true),
}));

import * as authentica from "@/lib/authentica/client";
import { ensureUserForContact } from "@/lib/supabase/identity";
import { mintSession } from "@/lib/supabase/session";
import {
  ensureProfile,
  needsOnboarding,
} from "@/repositories/profile-repository";
import {
  requestOtp,
  verifyOtpAndSignIn,
  AuthResult,
} from "@/services/auth-service";
import { __resetRateLimits } from "@/lib/auth/rate-limit";

const IP = "9.9.9.9";

beforeEach(() => {
  __resetRateLimits();
  vi.clearAllMocks();
  authentica.sendOtp.mockResolvedValue(true);
  authentica.verifyOtp.mockResolvedValue(true);
  ensureUserForContact.mockResolvedValue({
    userId: "real-user",
    created: false,
  });
  mintSession.mockResolvedValue(true);
  ensureProfile.mockResolvedValue({ ok: true, profile: { name: "A" } });
  needsOnboarding.mockReturnValue(false);
});

describe("client-supplied fields cannot shortcut verification", () => {
  it("ignores an injected userId and uses the resolved identity instead", async () => {
    await requestOtp({ contact: "a@b.com", channel: "email", ip: IP });
    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
      userId: "attacker-chosen-id",
      user_id: "attacker-chosen-id",
    });

    expect(res.result).toBe(AuthResult.OK);
    expect(res.userId).toBe("real-user");
    expect(mintSession).toHaveBeenCalledWith(expect.anything(), "real-user");
  });

  it("ignores a client-supplied verified flag and still consults Authentica", async () => {
    await requestOtp({ contact: "a@b.com", channel: "email", ip: IP });
    authentica.verifyOtp.mockResolvedValueOnce(false);

    const res = await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "000000",
      ip: IP,
      verified: true,
      result: "ok",
    });

    expect(res.result).toBe(AuthResult.INVALID_CODE);
    expect(authentica.verifyOtp).toHaveBeenCalledTimes(1);
    expect(mintSession).not.toHaveBeenCalled();
  });

  it("ignores an injected channel override on the identity", async () => {
    await requestOtp({ contact: "a@b.com", channel: "email", ip: IP });
    await verifyOtpAndSignIn({
      contact: "a@b.com",
      channel: "email",
      otp: "123456",
      ip: IP,
      identity: { channel: "whatsapp", phone: "+966500000000" },
    });

    expect(ensureUserForContact).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "email", email: "a@b.com" }),
    );
  });
});

/* ---------- AUTH-010: long-but-valid local parts ---------- */

describe("email length boundaries", () => {
  it("accepts a 60-character local part", () => {
    const local = "a".repeat(60);
    expect(normalizeEmail(local + "@example.com")).toBe(local + "@example.com");
  });

  it("rejects a 65-character local part", () => {
    expect(normalizeEmail("a".repeat(65) + "@example.com")).toBeNull();
  });
});

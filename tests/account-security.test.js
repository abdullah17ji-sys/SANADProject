import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  passwordSchema,
  passwordCapability,
  recoveryDestination,
  recoveryTokenFromFragment,
} from "@/lib/auth/password-validation";
import { mergeNotificationPreferences } from "@/lib/auth/notification-preferences";
import en from "@/lib/i18n/messages/en.json";
import ar from "@/lib/i18n/messages/ar.json";
import * as repository from "@/repositories/account-security-repository";
import { claimActiveSession } from "@/services/active-session-service";
import {
  changeAccountPassword,
  completePasswordRecovery,
  sendPasswordRecovery,
} from "@/services/account-security-service";

vi.mock("@/services/active-session-service", () => ({
  claimActiveSession: vi.fn(async () => ({ ok: true, replaced: null })),
}));
vi.mock("@/repositories/account-security-repository", () => ({
  getAccountSecuritySession: vi.fn(),
  requestRecoveryEmail: vi.fn(),
  verifyRecoveryToken: vi.fn(),
  updateSessionPassword: vi.fn(),
}));
const input = {
  password: " example-password ",
  confirmation: " example-password ",
};
const user = {
  id: "session-user",
  email: "test@example.test",
  email_confirmed_at: "2026-01-01",
};
const token = "a".repeat(64);
afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  repository.getAccountSecuritySession.mockResolvedValue({ user });
  repository.verifyRecoveryToken.mockResolvedValue({ user });
  repository.updateSessionPassword.mockResolvedValue({ error: null });
});

describe("password validation and provider capabilities", () => {
  it.each(["", "1234567", "a".repeat(129)])(
    "rejects invalid length %s",
    (password) => {
      expect(
        passwordSchema.safeParse({ password, confirmation: password }).success,
      ).toBe(false);
    },
  );
  it("preserves whitespace and rejects mismatches and target IDs", () => {
    expect(passwordSchema.parse(input)).toEqual(input);
    expect(
      passwordSchema.safeParse({ ...input, confirmation: "different" }).success,
    ).toBe(false);
    expect(
      passwordSchema.safeParse({ ...input, userId: "other" }).success,
    ).toBe(false);
  });
  it.each([
    [null, "signedOut"],
    [{ phone: "+10000000000" }, "phoneUnsupported"],
    [{ ...user, phone: "+10000000000" }, "phoneUnsupported"],
    [{ ...user, identities: [{ provider: "phone" }] }, "phoneUnsupported"],
    [{ email: user.email }, "emailRequired"],
    [user, "supported"],
    [{ ...user, identities: [{ provider: "google" }] }, "supported"],
  ])("classifies account %#", (account, expected) =>
    expect(passwordCapability(account)).toBe(expected),
  );
});

describe("session-owned password service", () => {
  it("updates only the authenticated session and preserves the password", async () => {
    expect(await changeAccountPassword(input)).toEqual({ ok: true });
    expect(repository.updateSessionPassword).toHaveBeenCalledWith(
      { user },
      input.password,
    );
  });
  it("rejects signed-out callers", async () => {
    repository.getAccountSecuritySession.mockResolvedValue(null);
    expect(await changeAccountPassword(input)).toEqual({ error: "signedOut" });
    expect(repository.updateSessionPassword).not.toHaveBeenCalled();
  });
  it("blocks phone-linked users on the server", async () => {
    repository.getAccountSecuritySession.mockResolvedValue({
      user: { ...user, phone: "+10000000000" },
    });
    expect(await changeAccountPassword(input)).toEqual({
      error: "phoneUnsupported",
    });
    expect(repository.updateSessionPassword).not.toHaveBeenCalled();
  });
  it("rejects malformed input before accessing auth", async () => {
    expect(await changeAccountPassword({ ...input, userId: "other" })).toEqual({
      error: "passwordLength",
    });
    expect(repository.getAccountSecuritySession).not.toHaveBeenCalled();
  });
  it("does not expose provider error details", async () => {
    repository.updateSessionPassword.mockResolvedValue({
      error: { message: "sensitive detail" },
    });
    expect(await changeAccountPassword(input)).toEqual({
      error: "updateFailed",
    });
  });
  it("handles required reauthentication", async () => {
    repository.updateSessionPassword.mockResolvedValue({
      error: { code: "reauthentication_needed" },
    });
    expect(await changeAccountPassword(input)).toEqual({
      error: "reauthenticate",
    });
  });
});

describe("recovery", () => {
  it("uses fixed local and configured production destinations", () => {
    expect(recoveryDestination()).toBe("http://127.0.0.1:3000/reset-password");
    expect(
      recoveryDestination({
        NODE_ENV: "production",
        NEXT_PUBLIC_ROOT_DOMAIN: "sanad.example",
      }),
    ).toBe("https://sanad.example/reset-password");
    expect(
      recoveryDestination({ NEXT_PUBLIC_ROOT_DOMAIN: "evil.test/path" }),
    ).toBeNull();
    expect(recoveryDestination({})).toBeNull();
  });
  it.each([null, { message: "unknown user" }, { message: "rate limited" }])(
    "returns the same request response %#",
    async (error) => {
      repository.requestRecoveryEmail.mockResolvedValue({ error });
      expect(await sendPasswordRecovery(" test@example.test ")).toEqual({
        ok: true,
      });
      expect(repository.requestRecoveryEmail).toHaveBeenCalledWith(
        "test@example.test",
        "http://127.0.0.1:3000/reset-password",
      );
    },
  );
  it("also conceals thrown provider errors", async () => {
    repository.requestRecoveryEmail.mockRejectedValue(new Error("private"));
    expect(await sendPasswordRecovery(user.email)).toEqual({ ok: true });
  });
  it("rejects malformed email", async () => {
    expect(await sendPasswordRecovery("invalid")).toEqual({
      error: "invalidEmail",
    });
    expect(repository.requestRecoveryEmail).not.toHaveBeenCalled();
  });
  it("fails closed when the trusted destination is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_ROOT_DOMAIN", "");
    expect(await sendPasswordRecovery(user.email)).toEqual({
      error: "configuration",
    });
    expect(repository.requestRecoveryEmail).not.toHaveBeenCalled();
  });
  it.each([null, "", "bad", "https://evil.test"])(
    "rejects missing/malformed token %#",
    async (value) => {
      expect(await completePasswordRecovery(input, value)).toEqual({
        error: "invalidRecovery",
      });
      expect(repository.verifyRecoveryToken).not.toHaveBeenCalled();
    },
  );
  it("rejects expired/reused tokens even if already signed in", async () => {
    repository.verifyRecoveryToken.mockResolvedValue(null);
    expect(await completePasswordRecovery(input, token)).toEqual({
      error: "invalidRecovery",
    });
    expect(repository.updateSessionPassword).not.toHaveBeenCalled();
    expect(repository.getAccountSecuritySession).not.toHaveBeenCalled();
  });
  it("makes the recovery session the only active one on its site (NFR04)", async () => {
    repository.verifyRecoveryToken.mockResolvedValue({
      user,
      accessToken: "recovery-access-token",
    });
    await completePasswordRecovery(input, token, { site: "academy:math" });
    expect(claimActiveSession).toHaveBeenCalledWith({
      userId: "session-user",
      site: "academy:math",
      accessToken: "recovery-access-token",
    });
  });
  it("uses the verified recovery session", async () => {
    expect(await completePasswordRecovery(input, token)).toEqual({ ok: true });
    expect(repository.verifyRecoveryToken).toHaveBeenCalledWith(token);
    expect(repository.updateSessionPassword).toHaveBeenCalledWith(
      { user },
      input.password,
    );
  });
  it("validates before consuming a token", async () => {
    expect(
      await completePasswordRecovery(
        { ...input, confirmation: "different" },
        token,
      ),
    ).toEqual({ error: "mismatch" });
    expect(repository.verifyRecoveryToken).not.toHaveBeenCalled();
  });
  it("requires a new link after a redeemed-token update failure", async () => {
    repository.updateSessionPassword.mockResolvedValue({ error: {} });
    expect(await completePasswordRecovery(input, token)).toEqual({
      error: "resetFailed",
    });
  });
  it("accepts only recovery fragments", () => {
    expect(
      recoveryTokenFromFragment(`#token_hash=${token}&type=recovery`),
    ).toBe(token);
    expect(
      recoveryTokenFromFragment(`#token_hash=${token}&type=signup`),
    ).toBeNull();
    expect(recoveryTokenFromFragment("")).toBeNull();
  });
});

describe("notification preservation and localization", () => {
  it("preserves hidden and unsubmitted preferences, including unknown keys", () => {
    const old = {
      newEnrollments: true,
      teachingTips: true,
      future: true,
      productUpdates: true,
    };
    const form = new FormData();
    form.append("preference", "productUpdates");
    form.append("preference", "newEnrollments");
    expect(mergeNotificationPreferences(old, form, false)).toEqual({
      ...old,
      productUpdates: false,
    });
    expect(old.productUpdates).toBe(true);
    expect(mergeNotificationPreferences(old, new FormData(), true)).toEqual(
      old,
    );
  });
  it("updates a submitted instructor preference only", () => {
    const form = new FormData();
    form.append("preference", "teachingTips");
    form.append("teachingTips", "on");
    expect(
      mergeNotificationPreferences({ newEnrollments: true }, form, true),
    ).toEqual({ newEnrollments: true, teachingTips: true });
  });
  it("provides matching nonempty Arabic and English security keys", () => {
    const flatten = (obj) =>
      Object.entries(obj).flatMap(([key, value]) =>
        typeof value === "object"
          ? flatten(value).map((child) => `${key}.${child}`)
          : (expect(value.trim()).not.toBe(""), [key]),
      );
    expect(flatten(ar.Settings.security.password).sort()).toEqual(
      flatten(en.Settings.security.password).sort(),
    );
    for (const messages of [en, ar]) {
      expect(messages.Settings.notifications.notice).toBeTruthy();
      expect(messages.Auth.forgotPassword).toBeTruthy();
    }
  });
});

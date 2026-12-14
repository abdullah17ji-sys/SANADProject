import { normalizeContact, contactKey, maskContact } from "@/lib/auth/contact";
import {
  checkSendAllowed,
  recordSend,
  checkVerifyAllowed,
  recordFailedVerify,
  consumeChallenge,
} from "@/lib/auth/rate-limit";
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
  normalizeIntent,
} from "@/repositories/profile-repository";
import { isAdminConfigured } from "@/lib/supabase/admin";
import { signupIntentFor } from "@/lib/auth/signup-intent";
import { claimActiveSession } from "@/services/active-session-service";

/**
 * Orchestration for passwordless OTP sign-in.
 *
 * ACCOUNT ENUMERATION: every outcome that depends on whether a contact is
 * already registered returns the same result to the caller. The service never
 * reveals existence — not in the body, not in the status code. `created` is
 * returned for logging/metrics only and must never be echoed to the client.
 */

export const AuthResult = Object.freeze({
  OK: "ok",
  INVALID_CONTACT: "invalid_contact",
  INVALID_CODE: "invalid_code",
  RATE_LIMITED: "rate_limited",
  EXPIRED: "expired",
  PROVIDER_DOWN: "provider_down",
  NOT_CONFIGURED: "not_configured",
});

function logAuthEvent(event, identity, extra = {}) {
  // Masked contact only. Never log OTPs, tokens, keys, or raw contacts.
  console.info(
    "[auth]",
    JSON.stringify({
      event,
      contact: identity ? maskContact(identity) : "unknown",
      ...extra,
    }),
  );
}

export async function requestOtp({ contact, channel, ip }) {
  const identity = normalizeContact(contact, channel);
  if (!identity) return { result: AuthResult.INVALID_CONTACT };

  const cKey = contactKey(identity);
  const ipKey = `ip:${ip || "unknown"}`;

  const gate = checkSendAllowed(cKey, ipKey);
  if (!gate.ok) {
    logAuthEvent("otp_send_throttled", identity, { reason: gate.reason });
    return { result: AuthResult.RATE_LIMITED, retryAfterMs: gate.retryAfterMs };
  }

  try {
    await authentica.sendOtp({
      channel: identity.channel,
      email: identity.email,
      phone: identity.phone,
    });
  } catch (err) {
    if (err?.kind === "config") {
      logAuthEvent("otp_send_misconfigured", identity);
      return { result: AuthResult.NOT_CONFIGURED };
    }
    // status + provider message (never the key/OTP) so upstream refusals are diagnosable.
    logAuthEvent("otp_send_failed", identity, {
      kind: err?.kind,
      status: err?.status ?? null,
      message: err?.message ?? null,
    });
    return { result: AuthResult.PROVIDER_DOWN };
  }

  // Counted only once the provider accepted it, so an outage does not burn
  // the user's quota.
  recordSend(cKey, ipKey);
  logAuthEvent("otp_sent", identity, { channel: identity.channel });
  return { result: AuthResult.OK };
}

export async function verifyOtpAndSignIn({
  contact,
  channel,
  otp,
  ip,
  role,
  site = "platform",
}) {
  const identity = normalizeContact(contact, channel);
  if (!identity) return { result: AuthResult.INVALID_CONTACT };

  const code = typeof otp === "string" ? otp.trim() : "";
  if (!/^[0-9]{4,8}$/.test(code)) return { result: AuthResult.INVALID_CODE };

  const cKey = contactKey(identity);
  const ipKey = `ip:${ip || "unknown"}`;

  const gate = checkVerifyAllowed(cKey, ipKey);
  if (!gate.ok) {
    logAuthEvent("otp_verify_blocked", identity, { reason: gate.reason });
    // expired / no_challenge both surface as EXPIRED so the UI can offer a
    // resend. Neither reveals whether the account exists.
    if (gate.reason === "expired" || gate.reason === "no_challenge") {
      return { result: AuthResult.EXPIRED };
    }
    return { result: AuthResult.RATE_LIMITED };
  }

  let verified;
  try {
    verified = await authentica.verifyOtp({
      channel: identity.channel,
      email: identity.email,
      phone: identity.phone,
      otp: code,
    });
  } catch (err) {
    // A provider outage must never be read as a successful verification.
    logAuthEvent("otp_verify_provider_error", identity, { kind: err?.kind });
    if (err?.kind === "config") return { result: AuthResult.NOT_CONFIGURED };
    return { result: AuthResult.PROVIDER_DOWN };
  }

  if (!verified) {
    recordFailedVerify(cKey, ipKey);
    logAuthEvent("otp_verify_failed", identity);
    return { result: AuthResult.INVALID_CODE };
  }

  if (!isAdminConfigured()) {
    logAuthEvent("otp_verify_no_service_key", identity);
    return { result: AuthResult.NOT_CONFIGURED };
  }

  // Spend the code the moment it is confirmed, before any downstream work, so
  // a replay cannot ride a retry of the steps below.
  consumeChallenge(cKey, ipKey);

  let userId;
  let created;
  try {
    ({ userId, created } = await ensureUserForContact(identity));
  } catch (err) {
    logAuthEvent("user_resolve_failed", identity, { code: err?.code });
    return {
      result:
        err?.code === "missing_migration"
          ? AuthResult.NOT_CONFIGURED
          : AuthResult.PROVIDER_DOWN,
    };
  }

  let minted;
  try {
    minted = await mintSession(identity, userId);
  } catch (err) {
    logAuthEvent("session_mint_failed", identity, { code: err?.code });
    return { result: AuthResult.PROVIDER_DOWN, mintCode: err?.code };
  }

  // NFR04: this session replaces any other on the same site. Best-effort by design: it
  // never throws, and a failed claim must not undo a sign-in that already succeeded.
  const claim = await claimActiveSession({
    userId,
    site,
    accessToken: minted?.accessToken,
  });
  if (!claim.ok) {
    logAuthEvent("active_session_claim_failed", identity, {
      reason: claim.reason,
    });
  }

  // Best-effort: a missing display name must not block a sign-in that has
  // already succeeded.
  const profileState = await ensureProfile(userId);
  const metadata = await getUserMetadata(userId);

  // Which door they came through. A cosmetic label — it selects a greeting and
  // a landing page, never a permission — so a failed write is not worth
  // failing the sign-in over.
  const intent = signupIntentFor({
    door: normalizeIntent(role),
    current: metadata.signup_intent,
    site,
  });
  if (intent && metadata.signup_intent !== intent) {
    await mergeUserMetadata(userId, { signup_intent: intent }, metadata);
    metadata.signup_intent = intent;
  }

  const onboarding = profileState.ok
    ? needsOnboarding(profileState.profile, {
        email: identity.channel === "email" ? identity.email : null,
        metadata,
      })
    : true;

  logAuthEvent("signed_in", identity, { created, onboarding });
  return {
    result: AuthResult.OK,
    userId,
    created,
    needsOnboarding: onboarding,
  };
}

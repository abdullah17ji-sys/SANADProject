import {
  passwordCapability,
  passwordError,
  recoveryDestination,
  recoveryEmailSchema,
  recoveryTokenSchema,
} from "@/lib/auth/password-validation";
import {
  getAccountSecuritySession,
  requestRecoveryEmail,
  verifyRecoveryToken,
  updateSessionPassword,
} from "@/repositories/account-security-repository";
import { claimActiveSession } from "@/services/active-session-service";

async function savePassword(session, input) {
  const capability = passwordCapability(session?.user);
  if (capability !== "supported") return { error: capability };
  const { error } = await updateSessionPassword(session, input.password);
  if (error)
    return {
      error:
        error.code === "reauthentication_needed"
          ? "reauthenticate"
          : "updateFailed",
    };
  return { ok: true };
}

export async function changeAccountPassword(input) {
  const error = passwordError(input);
  if (error) return { error };
  try {
    const session = await getAccountSecuritySession();
    return await savePassword(session, input);
  } catch {
    return { error: "updateFailed" };
  }
}

export async function sendPasswordRecovery(email) {
  const parsed = recoveryEmailSchema.safeParse(email);
  if (!parsed.success) return { error: "invalidEmail" };
  const destination = recoveryDestination();
  if (!destination) return { error: "configuration" };
  try {
    // Provider errors, throttling and unknown addresses deliberately share the
    // same response. Supabase applies its recovery/email rate limits.
    await requestRecoveryEmail(parsed.data, destination);
  } catch {
    /* Never disclose provider details or account existence. */
  }
  return { ok: true };
}

export async function completePasswordRecovery(
  input,
  token,
  { site = "platform" } = {},
) {
  const error = passwordError(input);
  if (error) return { error };
  if (!recoveryTokenSchema.safeParse(token).success)
    return { error: "invalidRecovery" };
  try {
    const session = await verifyRecoveryToken(token);
    if (!session) return { error: "invalidRecovery" };
    // NFR04: redeeming the token signs this browser in, replacing any other session here.
    await claimActiveSession({
      userId: session.user.id,
      site,
      accessToken: session.accessToken,
    });
    const result = await savePassword(session, input);
    // A redeemed token cannot be reused if the subsequent update failed.
    return result.error === "updateFailed" || result.error === "reauthenticate"
      ? { error: "resetFailed" }
      : result;
  } catch {
    return { error: "resetFailed" };
  }
}

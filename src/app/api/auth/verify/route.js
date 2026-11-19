import { verifyOtpAndSignIn, AuthResult } from "@/services/auth-service";
import { clientIp, isSameOrigin, jsonError, jsonOk } from "@/lib/auth/http";
import { siteKeyFromHeaders } from "@/lib/auth/active-session";
import {
  HOME_DESTINATION,
  onboardingPath,
  safeRedirectPath,
} from "@/lib/auth/redirect";

/**
 * POST /api/auth/verify  { contact, channel, otp, next? }
 *
 * The ONLY endpoint that may create a session. Identity comes solely from the
 * contact whose OTP Authentica just confirmed — the client cannot pass a user
 * id, an "already verified" flag, or anything else that would shortcut this.
 */
export async function POST(request) {
  if (!isSameOrigin(request)) return jsonError("forbidden", 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError("invalid_code", 400);
  }

  const outcome = await verifyOtpAndSignIn({
    contact: body?.contact,
    channel: body?.channel,
    otp: body?.otp,
    ip: clientIp(request),
    role: body?.role,
    site: siteKeyFromHeaders(request.headers),
  });

  switch (outcome.result) {
    case AuthResult.OK: {
      // Onboarding wins over `next` so a nameless account cannot slip past it;
      // `next` rides along so they still end up where they were going.
      const destination = outcome.needsOnboarding
        ? onboardingPath(body?.next)
        : safeRedirectPath(body?.next, HOME_DESTINATION);
      return jsonOk({ redirectTo: destination });
    }
    case AuthResult.INVALID_CONTACT:
      return jsonError("invalid_contact", 400);
    case AuthResult.INVALID_CODE:
      return jsonError("invalid_code", 400);
    case AuthResult.EXPIRED:
      return jsonError("expired", 400);
    case AuthResult.RATE_LIMITED:
      return jsonError("rate_limited", 429);
    case AuthResult.NOT_CONFIGURED:
      return jsonError("not_configured", 503);
    default:
      return jsonError("provider_down", 503);
  }
}

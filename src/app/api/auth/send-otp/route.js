import { requestOtp } from "@/services/auth-service";
import { AuthResult } from "@/services/auth-service";
import { clientIp, isSameOrigin, jsonError, jsonOk } from "@/lib/auth/http";

/**
 * POST /api/auth/send-otp  { contact, channel }
 *
 * Always responds identically whether or not the contact is registered.
 */
export async function POST(request) {
  if (!isSameOrigin(request)) return jsonError("forbidden", 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonError("invalid_contact", 400);
  }

  const { result, retryAfterMs } = await requestOtp({
    contact: body?.contact,
    channel: body?.channel,
    ip: clientIp(request),
  });

  switch (result) {
    case AuthResult.OK:
      return jsonOk();
    case AuthResult.INVALID_CONTACT:
      return jsonError("invalid_contact", 400);
    case AuthResult.RATE_LIMITED:
      return jsonError("rate_limited", 429, {
        "Retry-After": String(Math.ceil((retryAfterMs ?? 60000) / 1000)),
      });
    case AuthResult.NOT_CONFIGURED:
      return jsonError("not_configured", 503);
    default:
      return jsonError("provider_down", 503);
  }
}

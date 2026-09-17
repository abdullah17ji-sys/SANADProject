/**
 * Shared request helpers for auth route handlers.
 */

/** Best-effort client IP for rate-limit bucketing. */
export function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return (
    request.headers.get("x-real-ip") ||
    request.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

/**
 * Same-origin check. The Supabase auth cookies are SameSite=Lax, which already
 * blocks cross-site POSTs, but an explicit Origin check costs nothing and
 * closes the gap for clients that mishandle SameSite.
 */
export function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true; // same-origin fetches may omit Origin
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export function jsonError(code, status, extraHeaders = {}) {
  return Response.json(
    { ok: false, code },
    { status, headers: { "Cache-Control": "no-store", ...extraHeaders } }
  );
}

export function jsonOk(body = {}) {
  return Response.json(
    { ok: true, ...body },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

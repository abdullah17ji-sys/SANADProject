import { requestHost, rootDomain, slugFromHost } from "@/lib/academies/url";

/**
 * NFR04: one active session per account on each site.
 *
 * SANAD and every academy subdomain keep their own auth cookie, so "one session" is counted
 * per site: signing in to the same site on a new device closes the old one, while a student
 * can still be signed in to two different academies. The latest sign-in on a site is stored
 * in public.active_sessions; the proxy compares the browser's session with it.
 *
 * Pure apart from the injected Supabase client, so it runs in the proxy.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "platform" for SANAD itself, "academy:<slug>" for an academy site. */
export function siteKey(academySlug) {
  return academySlug ? `academy:${academySlug}` : "platform";
}

/** The site a request is for, from its (forwarded) host. */
export function siteKeyFromHeaders(headers, root = rootDomain()) {
  return siteKey(slugFromHost(requestHost(headers), root));
}

/**
 * The session_id claim of a Supabase access token, or null. The token is not verified here:
 * callers only pass tokens Supabase just issued or getUser() just accepted.
 */
export function sessionIdFromAccessToken(accessToken) {
  if (typeof accessToken !== "string") return null;
  const parts = accessToken.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    const id = payload?.session_id;
    return typeof id === "string" && UUID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * Whether this browser's session is still the active one.
 *
 * Reads all of the caller's rows (RLS: their own only). The session is current when it is
 * recorded on any site, or when the account has no rows at all (signed in before this
 * feature). Otherwise it was replaced, or it never was recorded while others are, and the
 * site name can't rescue it: the site comes from the forwarded host, which a client can set.
 *
 * A failed lookup or a token without a session id counts as current: a database hiccup must
 * not sign everyone out.
 */
export async function sessionIsCurrent(supabase, accessToken) {
  const sessionId = sessionIdFromAccessToken(accessToken);
  if (!sessionId) return true;
  const { data, error } = await supabase
    .from("active_sessions")
    .select("site, session_id");
  if (error) {
    console.error("[auth] active session lookup failed:", error.message);
    return true;
  }
  const rows = data ?? [];
  return rows.length === 0 || rows.some((r) => r.session_id === sessionId);
}

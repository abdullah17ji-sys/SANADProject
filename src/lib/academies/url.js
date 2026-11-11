/**
 * Public academy addresses: <slug>.<root domain> (e.g. academytest.sanad.app).
 * NEXT_PUBLIC_ROOT_DOMAIN holds the root (with port in dev, e.g. localhost:3000).
 * Without it the old /a/<slug> path is used. Pure, so it runs in the proxy and the browser.
 */

const RESERVED = new Set(["www", "app", "api"]);

export function rootDomain() {
  return (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "").trim().toLowerCase();
}

function protocolFor(root) {
  return /^(localhost|127\.0\.0\.1)(:|$)/.test(root) ? "http" : "https";
}

/** Text to show for an academy address. */
export function academyLabel(slug, root = rootDomain()) {
  return root ? `${slug}.${root}` : `/a/${slug}`;
}

/** Link to open an academy's public page. */
export function academyUrl(slug, root = rootDomain()) {
  return root ? `${protocolFor(root)}://${slug}.${root}` : `/a/${slug}`;
}

/**
 * The host the visitor actually used. Prefer x-forwarded-host: Next.js follows a Server
 * Action's redirect() with an internal fetch whose Host is the server's own origin (no
 * academy subdomain), but it forwards the original host in x-forwarded-host, as hosting
 * platforms do. Trusting it can't raise anyone's access: at most a request is treated as
 * an academy site, where everyone is a student.
 * @param {{ get(name: string): string | null }} headers
 */
export function requestHost(headers) {
  const forwarded = headers.get("x-forwarded-host");
  return (forwarded ? forwarded.split(",")[0].trim() : null) || headers.get("host");
}

/** The academy slug when `host` is <slug>.<root>, otherwise null. */
export function slugFromHost(host, root = rootDomain()) {
  if (!root || !host) return null;
  const h = host.toLowerCase();
  if (!h.endsWith(`.${root}`)) return null;
  const sub = h.slice(0, -(root.length + 1));
  if (!sub || sub.includes(".") || RESERVED.has(sub)) return null;
  return sub;
}

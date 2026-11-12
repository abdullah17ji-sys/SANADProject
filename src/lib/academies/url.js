/**
 * Public academy addresses: <slug>.<root domain> (e.g. academytest.sanad.app).
 * NEXT_PUBLIC_ROOT_DOMAIN holds the root (e.g. sanad.app, or localhost in dev). Any port on it
 * is only a default: hosts match by name, and links use the port the visitor is on (siteRoot).
 * Without it the old /a/<slug> path is used. Pure, so it runs in the proxy and the browser.
 */

const RESERVED = new Set(["www", "app", "api"]);

export function rootDomain() {
  return (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "").trim().toLowerCase();
}

/** "name:port" → { name, port }; port is "" when absent. */
function splitHost(host) {
  const m = host.toLowerCase().match(/^(.*?)(?::(\d+))?$/);
  return { name: m[1], port: m[2] ?? "" };
}

/**
 * The root as the visitor reaches it: the configured name with the request's port, so the
 * same build serves on :3000, :6060 or any other port. Hosts outside the root keep the default.
 */
export function siteRoot(host, root = rootDomain()) {
  if (!root || !host) return root;
  const r = splitHost(root);
  const h = splitHost(host);
  if (h.name !== r.name && !h.name.endsWith(`.${r.name}`)) return root;
  return h.port ? `${r.name}:${h.port}` : r.name;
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
  return (
    (forwarded ? forwarded.split(",")[0].trim() : null) || headers.get("host")
  );
}

/** The academy slug when `host` is <slug>.<root> on any port, otherwise null. */
export function slugFromHost(host, root = rootDomain()) {
  if (!root || !host) return null;
  const h = splitHost(host).name;
  const r = splitHost(root).name;
  if (!h.endsWith(`.${r}`)) return null;
  const sub = h.slice(0, -(r.length + 1));
  if (!sub || sub.includes(".") || RESERVED.has(sub)) return null;
  return sub;
}

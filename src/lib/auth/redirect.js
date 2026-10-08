/**
 * Open-redirect protection.
 *
 * Any user-supplied "next" destination passes through here. Only same-origin
 * absolute paths survive; everything else collapses to a safe default.
 * Blocks //evil.com (protocol-relative), https://evil.com, backslash tricks,
 * and control characters.
 */

const DEFAULT_DESTINATION = "/";

// Paths a signed-in user should never be sent back to.
const AUTH_PATHS = new Set([
  "/login",
  "/register",
  "/onboarding",
  "/join/student",
  "/join/instructor",
]);

// Control characters / whitespace that browsers may strip or ignore, which
// would otherwise let "/ /evil.com" or a tab-split URL slip through.
function hasUnsafeChars(value) {
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function safeRedirectPath(input, fallback = DEFAULT_DESTINATION) {
  if (typeof input !== "string") return fallback;

  const value = input.trim();
  if (!value) return fallback;

  if (hasUnsafeChars(value)) return fallback;

  // Some browsers treat a backslash like a forward slash, turning
  // "/\evil.com" into a protocol-relative URL.
  if (value.includes("\\")) return fallback;

  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//")) return fallback;

  // Reject anything that resolves to an origin of its own.
  try {
    const parsed = new URL(value, "https://sanad.invalid");
    if (parsed.origin !== "https://sanad.invalid") return fallback;
    if (AUTH_PATHS.has(parsed.pathname)) return fallback;
    const path = parsed.pathname + parsed.search + parsed.hash;
    return path || fallback;
  } catch {
    return fallback;
  }
}

/** Where a signed-in user goes when nothing else was asked for. */
export const HOME_DESTINATION = "/dashboard";

/**
 * The onboarding (name) step, carrying the place the user was heading to so
 * they still get there afterwards — e.g. back to the academy they joined from.
 */
export function onboardingPath(next) {
  const target = safeRedirectPath(next, HOME_DESTINATION);
  return target === HOME_DESTINATION
    ? "/onboarding"
    : `/onboarding?next=${encodeURIComponent(target)}`;
}

export { DEFAULT_DESTINATION };

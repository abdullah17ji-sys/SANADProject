/**
 * The sign-up intent to record at sign-in, or null to leave the account as it is.
 *
 * The door the visitor came through wins. Without one (/login, /register), a new account on
 * SANAD itself is an instructor's: students sign up from an academy. An account that already
 * has an intent keeps it, so a student signing in on SANAD stays a student.
 *
 * @param {{ door: "student"|"instructor"|null, current?: string, site: string }} o
 *   `site` is a siteKey(): "platform" or "academy:<slug>".
 */
export function signupIntentFor({ door, current, site }) {
  if (door) return door;
  return !current && site === "platform" ? "instructor" : null;
}

import { ACADEMY_LIMITS } from "@/lib/academies/validation";

/**
 * Pure rules for the public academy page (/a/[slug]). No I/O, so they are
 * unit-tested directly. RLS already hides hidden academies from everyone but
 * the owner; these rules decide what the page shows for a row it did get.
 */

/** Same format the slug CHECK constraint allows; anything else can't exist, so 404 without a query. */
export function isPublicSlug(value) {
  return (
    typeof value === "string" &&
    value.length >= ACADEMY_LIMITS.slugMin &&
    value.length <= ACADEMY_LIMITS.slugMax &&
    /^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(value) &&
    !value.includes("--")
  );
}

/**
 * "public" = anyone may see it, "preview" = hidden but the viewer owns it,
 * null = show 404 (hidden, and the viewer is not the owner).
 */
export function publicPageMode({ visible, isOwner }) {
  if (visible) return "public";
  if (isOwner) return "preview";
  return null;
}

/**
 * FR49: where "Join as a student" sends a signed-out visitor. After sign-up
 * (and the name step) they come back to this academy's page: "/" on the
 * academy's own subdomain, otherwise /a/<slug>. Same-origin paths only, so it
 * passes safeRedirectPath() unchanged.
 */
export function joinAcademyHref(slug, { onOwnSubdomain = false, back } = {}) {
  const target = back ?? (onOwnSubdomain ? "/" : `/a/${slug}`);
  return `/join/student?next=${encodeURIComponent(target)}`;
}

/** Base path of an academy's course pages: /courses on its own subdomain, else /a/<slug>/courses. */
export function academyCoursesBase(slug, { onOwnSubdomain = false } = {}) {
  return onOwnSubdomain ? "/courses" : `/a/${slug}/courses`;
}

/** Only a signed-out visitor of a live, open academy is invited to join. */
export function showJoinInvite({ signedIn, mode, maintenance }) {
  return !signedIn && mode === "public" && !maintenance;
}

/** Student sign-up only happens from an academy: its own subdomain or a /join link back to /a/<slug>. */
export function isAcademyStudentJoin({ onAcademyHost, next }) {
  if (onAcademyHost) return true;
  const match =
    typeof next === "string"
      ? next.match(/^\/a\/([^/?#]+)(?:\/courses\/[^/?#]+)?\/?$/)
      : null;
  return Boolean(match && isPublicSlug(match[1]));
}

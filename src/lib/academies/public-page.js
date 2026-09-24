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

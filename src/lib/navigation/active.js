/**
 * Which dashboard nav item is current. Pure, so the sidebar, the student bar and
 * their tests share one rule.
 */

/** "/dashboard" matches only itself; a section also matches its sub-pages. */
export function isActive(pathname, href) {
  if (!pathname || !href) return false;
  if (href === "/dashboard") return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

const GENERAL = "/dashboard/settings/general";

// "Academy" opens Settings > General (review M1). Branding still lives at
// /dashboard/academy until it is folded into General, so it counts as Academy too.
export const ACADEMY_LINK = {
  key: "academy",
  href: GENERAL,
  also: ["/dashboard/academy"],
};

// "Settings" covers every settings page except General, which belongs to Academy.
export const SETTINGS_LINK = {
  key: "settings",
  href: "/dashboard/settings/profile",
  match: "/dashboard/settings",
  except: [GENERAL],
};

/**
 * An item is current when the path is under `match` (or `href`) or one of `also`,
 * and not under any of `except`.
 */
export function isNavItemActive(pathname, item) {
  if ((item.except ?? []).some((href) => isActive(pathname, href)))
    return false;
  return [item.match ?? item.href, ...(item.also ?? [])].some((href) =>
    isActive(pathname, href),
  );
}

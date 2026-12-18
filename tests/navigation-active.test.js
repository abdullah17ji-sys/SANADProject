import { describe, expect, it } from "vitest";
import {
  ACADEMY_LINK,
  SETTINGS_LINK,
  isActive,
  isNavItemActive,
} from "@/lib/navigation/active";

describe("isActive", () => {
  it("matches /dashboard only on itself", () => {
    expect(isActive("/dashboard", "/dashboard")).toBe(true);
    expect(isActive("/dashboard/courses", "/dashboard")).toBe(false);
  });

  it("matches a section and its sub-pages", () => {
    expect(isActive("/dashboard/courses", "/dashboard/courses")).toBe(true);
    expect(
      isActive("/dashboard/courses/abc/materials", "/dashboard/courses"),
    ).toBe(true);
  });

  it("does not match a sibling that only shares a prefix", () => {
    expect(isActive("/dashboard/coursesx", "/dashboard/courses")).toBe(false);
  });

  it("is false without a pathname or href", () => {
    expect(isActive(null, "/dashboard")).toBe(false);
    expect(isActive("/dashboard", "")).toBe(false);
  });
});

describe("Academy nav item", () => {
  it("opens the general settings page", () => {
    expect(ACADEMY_LINK.href).toBe("/dashboard/settings/general");
  });

  it.each([
    "/dashboard/settings/general",
    "/dashboard/academy",
    "/dashboard/academy/branding",
  ])("is active on %s", (path) => {
    expect(isNavItemActive(path, ACADEMY_LINK)).toBe(true);
  });

  it.each(["/dashboard/settings/profile", "/dashboard", "/dashboard/courses"])(
    "is not active on %s",
    (path) => {
      expect(isNavItemActive(path, ACADEMY_LINK)).toBe(false);
    },
  );
});

describe("Settings nav item", () => {
  it.each([
    "/dashboard/settings",
    "/dashboard/settings/profile",
    "/dashboard/settings/security",
    "/dashboard/settings/maintenance",
    "/dashboard/settings/team",
  ])("is active on %s", (path) => {
    expect(isNavItemActive(path, SETTINGS_LINK)).toBe(true);
  });

  it.each(["/dashboard/settings/general", "/dashboard/academy", "/dashboard"])(
    "is not active on %s",
    (path) => {
      expect(isNavItemActive(path, SETTINGS_LINK)).toBe(false);
    },
  );
});

describe("isNavItemActive", () => {
  it("falls back to the href for plain items", () => {
    const item = { href: "/dashboard/students" };
    expect(isNavItemActive("/dashboard/students/s1", item)).toBe(true);
    expect(isNavItemActive("/dashboard/studio", item)).toBe(false);
  });
});

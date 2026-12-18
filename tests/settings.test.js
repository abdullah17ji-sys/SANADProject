import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Phase 8: the settings screens (76:2, 76:920, 76:1283, 76:1704, 76:2095).
const nav = vi.hoisted(() => ({ pathname: "/dashboard/settings/profile" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }),
}));
vi.mock("next-intl", () => ({
  useTranslations: (ns) => (key) => (ns ? `${ns}.${key}` : key),
  useLocale: () => "en",
}));
vi.mock("next/image", () => ({
  default: ({ src, alt, className }) => h("img", { src, alt, className }),
}));
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ signOut() {} }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/app/dashboard/settings/actions", () => {
  const noop = async () => ({});
  return {
    updateGeneralAction: noop,
    updateContactAction: noop,
    updatePoliciesAction: noop,
    updateMaintenanceAction: noop,
    updateNotificationsAction: noop,
    updateProfileAction: noop,
    setProfilePhotoAction: noop,
    removeProfilePhotoAction: noop,
  };
});
vi.mock("@/app/dashboard/academy/actions", () => {
  const noop = async () => ({});
  return {
    createAcademyAction: noop,
    updateAcademyAction: noop,
    setAcademyLogoAction: noop,
    removeAcademyLogoAction: noop,
    setAcademyCoverAction: noop,
    removeAcademyCoverAction: noop,
  };
});
vi.mock("@/app/account-security-actions", () => ({
  changePasswordAction: async () => ({}),
}));

const { SettingsShell } = await import("@/components/settings/settings-shell");
const { Field, Section, SwitchRow, SaveBar } =
  await import("@/components/settings/ui");
const { NotificationsSettings } =
  await import("@/app/dashboard/settings/notifications/notifications-settings");
const { SecuritySettings } =
  await import("@/app/dashboard/settings/security/security-settings");
const { ProfileSettings } =
  await import("@/app/dashboard/settings/profile/profile-settings");
const { GeneralSettings } =
  await import("@/app/dashboard/settings/general/general-settings");
const { ContactSettings } =
  await import("@/app/dashboard/settings/contact/contact-settings");
const { PoliciesSettings } =
  await import("@/app/dashboard/settings/policies/policies-settings");
const { MaintenanceSettings } =
  await import("@/app/dashboard/settings/maintenance/maintenance-settings");
const { TeamSettings } =
  await import("@/app/dashboard/settings/team/team-settings");
const { AcademyView } = await import("@/app/dashboard/academy/academy-view");

const html = (el) => renderToStaticMarkup(el);
const at = (pathname) => {
  nav.pathname = pathname;
};
const count = (out, s) => out.split(s).length - 1;
const SMALL_TEXT = /text-\[(9|10|11|12|13)px\]/;
const ODD_RADIUS = /rounded-\[|rounded-xl\b|rounded-md\b|rounded-sm\b/;
const SEPARATORS = /[\u00b7\u2013\u2014]/;

const academy = {
  id: "a1",
  name: "Modern Teaching",
  slug: "modern-teaching",
  description: "Short courses for teachers.",
  tagline: "Practical training",
  visible: true,
  maintenance: false,
  primaryColor: "#12543e",
  logoUrl: null,
  coverUrl: null,
  contactEmail: "",
  contactPhone: "",
  privacyPolicy: "",
  termsOfService: "",
};

/** Look rules every restyled settings view keeps. */
function expectClean(out) {
  expect(out).not.toMatch(SMALL_TEXT);
  expect(out).not.toMatch(ODD_RADIUS);
  expect(out).not.toMatch(SEPARATORS);
}

afterEach(() => at("/dashboard/settings/profile"));

describe("SettingsShell (instructor, 76:920)", () => {
  const shell = () =>
    html(h(SettingsShell, { instructor: true }, h("p", null, "body")));

  it("has one display h1 over a 3px ink rule, and no eyebrow", () => {
    const out = shell();
    expect(count(out, "<h1")).toBe(1);
    expect(out).toMatch(/<h1[^>]*font-display[^>]*>Settings\.title</);
    expect(out).toContain("border-b-[3px] border-ink");
    expect(out).not.toContain("Settings.eyebrow");
    expectClean(out);
  });

  it("shows the account and academy groups with 44px items and aria-current", () => {
    at("/dashboard/settings/security");
    const out = shell();
    expect(out).toContain("Settings.groups.academy");
    const current = out.match(/<a[^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('href="/dashboard/settings/security"');
    expect(current[0]).toContain("min-h-11");
    // The nav sits at the start, as drawn, not after the content.
    expect(out).not.toContain("lg:order-last");
  });
});

describe("SettingsShell (student, 76:2095)", () => {
  it("uses a green band with the title and three tabs, no academy group", () => {
    at("/dashboard/settings/profile");
    const out = html(h(SettingsShell, { instructor: false }, "x"));
    expect(count(out, "<h1")).toBe(1);
    expect(out).toContain("Settings.titleStudent");
    expect(out).toContain('data-surface="green"');
    expect(out).not.toContain("Settings.groups.academy");
    expect(out).not.toContain("/dashboard/settings/general");
    for (const key of ["profile", "security", "notifications"]) {
      expect(out).toContain(`Settings.nav.${key}.title`);
    }
    const current = out.match(/<a[^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current).toHaveLength(1);
    expect(current[0]).toContain("min-h-11");
    expectClean(out);
  });
});

describe("settings primitives", () => {
  it("Section is a 24px-radius card with a display h2", () => {
    const out = html(h(Section, { title: "T", body: "B" }, "c"));
    expect(out).toContain("rounded-3xl");
    expect(out).toMatch(/<h2[^>]*font-display[^>]*>T</);
    expectClean(out);
  });

  it("SwitchRow is a 44x24 role=switch with aria-checked and a visible label", () => {
    const on = html(
      h(SwitchRow, { name: "visible", title: "Public", defaultChecked: true }),
    );
    const off = html(h(SwitchRow, { name: "visible", title: "Public" }));
    expect(on).toMatch(/role="switch"/);
    expect(on).toContain('aria-checked="true"');
    expect(off).toContain('aria-checked="false"');
    expect(on).toContain('name="visible"');
    expect(on).toContain("h-6 w-11");
    expect(on).toContain(">Public<");
    expect(on).toContain("min-h-11");
  });

  it("Field links its error or hint to the control", () => {
    const bad = html(
      h(Field, { id: "f", label: "L", error: "E" }, h("input", { id: "f" })),
    );
    expect(bad).toContain('aria-invalid="true"');
    expect(bad).toContain('aria-describedby="f-error"');
    expect(bad).toMatch(/<p id="f-error" role="alert"/);
    const wrapped = html(
      h(
        Field,
        { id: "g", label: "L", hint: "H" },
        h("div", null, h("input", { id: "g" }), h("span", null, "x")),
      ),
    );
    expect(wrapped).toMatch(/<input id="g"[^>]*aria-describedby="g-hint"/);
    expect(wrapped).toContain('<p id="g-hint"');
    expect(wrapped).not.toContain("aria-invalid");
  });

  it("SaveBar keeps its status region mounted before anything is saved", () => {
    const out = html(
      h(SaveBar, { label: "Save", savingLabel: "s", savedLabel: "Saved" }),
    );
    expect(out).toContain('role="status"');
    expect(out).not.toContain("Saved");
  });

  it("SaveBar has a 44px submit button", () => {
    const out = html(
      h(SaveBar, { label: "Save", savingLabel: "s", savedLabel: "d" }),
    );
    expect(out).toMatch(/<button type="submit"[^>]*btn-primary/);
    expectClean(out);
  });
});

describe("NotificationsSettings (76:1704)", () => {
  it("keeps the delivery notice, makes no reminder promise and uses switches", () => {
    const out = html(h(NotificationsSettings, { prefs: {}, instructor: true }));
    expect(out).toContain("Settings.notifications.notice");
    expect(out).not.toMatch(/remind/i);
    expect(count(out, 'role="switch"')).toBe(6);
    expect(count(out, 'name="preference"')).toBe(6);
    expectClean(out);
  });

  it("hides the academy group from students", () => {
    const out = html(h(NotificationsSettings, { prefs: {} }));
    expect(count(out, 'role="switch"')).toBe(1);
  });
});

describe("SecuritySettings (76:1283)", () => {
  const security = (props = {}) =>
    html(
      h(SecuritySettings, {
        contact: "s@example.test",
        lastSignIn: "2026-12-17T10:00:00Z",
        providers: ["email", "google"],
        passwordCapability: "supported",
        ...props,
      }),
    );

  it("lists the ways to sign in read-only, with no unlink", () => {
    const out = security();
    expect(out).toContain("Settings.security.providers.email");
    expect(out).toContain("Settings.security.providers.google");
    expect(out).not.toMatch(/unlink/i);
    expectClean(out);
  });

  it("shows only this browser with its sign-in date and a sign out button", () => {
    const out = security();
    expect(count(out, "Settings.security.thisDevice")).toBe(1);
    expect(out).toContain("Settings.security.current");
    expect(out).toContain("Settings.security.signedInOn");
    expect(out).toMatch(/<button type="button"[^>]*btn-secondary[^>]*>/);
  });

  it("falls back to the one-time code when no provider is known", () => {
    expect(security({ providers: [] })).toContain(
      "Settings.security.oneTimeCode",
    );
  });
});

describe("ProfileSettings (76:920, 76:2095)", () => {
  const profile = (props = {}) =>
    html(
      h(ProfileSettings, {
        userId: "u1",
        name: "Salman",
        email: "s@example.test",
        phone: "",
        ...props,
      }),
    );

  it("students see the certificate name preview and its copy", () => {
    const out = profile();
    expect(out).toContain("Settings.profile.nameHintStudent");
    expect(out).toContain("Settings.profile.previewTitle");
    expect(out).toContain("Settings.profile.previewNote");
    expect(out).toContain('name="name"');
    expectClean(out);
  });

  it("instructors do not", () => {
    const out = profile({ instructor: true });
    expect(out).not.toContain("Settings.profile.previewTitle");
    expect(out).toContain('name="name"');
  });
});

describe("academy settings pages", () => {
  it.each([
    ["general", () => h(GeneralSettings, { academy, siteHost: "x.test" })],
    ["contact", () => h(ContactSettings, { academy })],
    ["policies", () => h(PoliciesSettings, { academy })],
    ["maintenance", () => h(MaintenanceSettings, { academy })],
    ["team", () => h(TeamSettings, { name: "Salman", contact: "s@x.test" })],
  ])("%s uses display section titles and the clean scale", (_, el) => {
    const out = html(el());
    expect(out).toMatch(/<h2[^>]*font-display/);
    expectClean(out);
  });

  it("general keeps its field names", () => {
    const out = html(h(GeneralSettings, { academy, siteHost: "x.test" }));
    for (const name of [
      "academyId",
      "primaryColor",
      "name",
      "slug",
      "tagline",
      "description",
      "visible",
    ]) {
      expect(out).toContain(`name="${name}"`);
    }
  });
});

describe("AcademyView branding inside the settings navigation (M1)", () => {
  it("renders in the settings shell with Branding current and no duplicate links", () => {
    at("/dashboard/academy");
    const out = html(
      h(AcademyView, {
        academy,
        stats: { courses: 3, published: 2, students: 6 },
        siteHost: "x.test",
      }),
    );
    expect(count(out, "<h1")).toBe(1);
    const current = out.match(/<a[^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('href="/dashboard/academy"');
    // Each settings page is linked once: from the side nav only.
    expect(count(out, 'href="/dashboard/settings/contact"')).toBe(1);
    expect(count(out, 'href="/dashboard/settings/team"')).toBe(1);
    expect(out).not.toMatch(SMALL_TEXT);
    expect(out).not.toMatch(SEPARATORS);
    // Visibility and maintenance are switches, posting the same names.
    expect(out).toContain('name="visible"');
    expect(count(out, 'role="switch"')).toBe(2);
    expect(out).toContain('name="maintenance"');
  });
});

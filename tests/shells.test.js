import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Shells read the route and copy from hooks; stub them so the markup is plain.
const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }),
}));
vi.mock("next-intl", () => ({
  useTranslations: (ns) => (key) => (ns ? `${ns}.${key}` : key),
  useLocale: () => "ar",
}));
vi.mock("next/image", () => ({
  default: ({ src, alt, width, height, className }) =>
    h("img", { src, alt, width, height, className }),
}));
vi.mock("@/components/dashboard/header-widgets", () => ({
  NotificationsBell: ({ triggerClassName }) =>
    h("span", { "data-widget": "bell", className: triggerClassName }),
  CreateMenu: () => h("span", { "data-widget": "create" }),
  SearchBox: () => h("span", { "data-widget": "search" }),
}));
vi.mock("@/components/home/header", () => ({
  LanguageMenu: ({ triggerClassName }) =>
    h("span", { "data-widget": "language", className: triggerClassName }),
  ThemeToggle: ({ className }) =>
    h("span", { "data-widget": "theme", className }),
}));
vi.mock("@/components/locale-provider", () => ({
  useLocaleSwitcher: () => ({ locale: "ar", setLocale() {} }),
}));
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ signOut() {} }),
}));
vi.mock("@/components/theme-provider", () => ({
  useTheme: () => ({ theme: "light", toggleTheme() {} }),
}));
vi.mock("@/components/live/live-call-provider", () => ({
  LiveCallProvider: ({ children }) => h("div", { "data-live": "" }, children),
}));
vi.mock("@/components/dashboard/live-refresh", () => ({
  LiveRefresh: () => h("span", { "data-widget": "live-refresh" }),
}));
vi.mock("@/app/dashboard/courses/actions", () => ({
  setCourseStatusAction: async () => ({}),
}));

const { DashboardSidebar } = await import("@/components/dashboard/sidebar");
const { DashboardHeader } = await import("@/components/dashboard/header");
const { StudentShell } = await import("@/components/dashboard/student-shell");
const { DashboardShell } = await import("@/components/dashboard/shell");
const { StudentCourseShell } =
  await import("@/components/learning/student-course-shell");
const { CourseShell } = await import("@/components/courses/course-shell");

const html = (el) => renderToStaticMarkup(el);
const at = (pathname) => {
  nav.pathname = pathname;
};
/** The opening tag of the first <a> whose href is exactly `href`. */
const linkTag = (out, href) => {
  const m = out.match(new RegExp(`<a[^>]*href="${href}"[^>]*>`));
  return m ? m[0] : "";
};
const VERTICAL_TOOTH = "M0 0H14V6H21V12H28V24H21V30H14V36H0Z";
const HORIZONTAL_TOOTH = "M0 0V14H6V21H12V28H24V21H30V14H36V0Z";

const user = { name: "Salman", email: "s@example.test", photoUrl: null };
const academy = { name: "Modern Teaching", slug: "modern-teaching" };

afterEach(() => at("/dashboard"));

describe("DashboardSidebar (instructor)", () => {
  const sidebar = (props = {}) =>
    html(h(DashboardSidebar, { ...user, academy, instructor: true, ...props }));

  it("is a green surface with a vertical crenellated edge", () => {
    const out = sidebar();
    expect(out).toContain('data-surface="green"');
    expect(out).toContain("bg-surface-green");
    expect(out).toContain(VERTICAL_TOOTH);
  });

  it("marks the current item with aria-current and a white fill", () => {
    at("/dashboard/courses/c1/materials");
    const out = sidebar();
    const tag = linkTag(out, "/dashboard/courses");
    expect(tag).toContain('aria-current="page"');
    expect(tag).toContain("bg-white");
    expect(linkTag(out, "/dashboard")).not.toContain("aria-current");
  });

  it("opens Academy at general settings and keeps it active on branding", () => {
    at("/dashboard/academy");
    const out = sidebar();
    expect(linkTag(out, "/dashboard/settings/general")).toContain(
      'aria-current="page"',
    );
    expect(linkTag(out, "/dashboard/settings/profile")).not.toContain(
      "aria-current",
    );
  });

  it("marks Settings active on the other settings pages", () => {
    at("/dashboard/settings/security");
    const out = sidebar();
    expect(linkTag(out, "/dashboard/settings/profile")).toContain(
      'aria-current="page"',
    );
    expect(linkTag(out, "/dashboard/settings/general")).not.toContain(
      "aria-current",
    );
  });

  it("has a gold New course button with theme-constant dark text", () => {
    const tag = linkTag(sidebar(), "/dashboard/courses/new");
    expect(tag).toContain("bg-warm");
    expect(tag).toContain("text-warm-foreground");
  });

  it("keeps a 44px collapse toggle inside the green panel and hides labels in the rail", () => {
    const out = sidebar({ collapsed: true, onToggle() {} });
    const toggle = out.match(
      /<button[^>]*aria-label="Dashboard\.sidebar\.expand"[^>]*>/,
    );
    expect(toggle).not.toBeNull();
    // One signal only: the label says what it does, no aria-expanded on top.
    expect(toggle[0]).not.toContain("aria-expanded");
    expect(toggle[0]).toContain("h-11 w-11");
    expect(toggle[0]).not.toContain('data-surface="light"');
    expect(out).toMatch(/class="sr-only"[^>]*>Dashboard\.sidebar\.courses/);
  });

  it("lets the panel scroll as a whole on short screens", () => {
    const panel = sidebar().match(/class="[^"]*\bbg-surface-green\b[^"]*"/);
    expect(panel?.[0]).toContain("overflow-y-auto");
  });

  it("never colours text ink on the green surface", () => {
    expect(sidebar()).not.toMatch(/\btext-ink\b(?!-)/);
  });
});

describe("DashboardHeader", () => {
  const header = (instructor = true, props = {}) =>
    html(
      h(DashboardHeader, {
        ...user,
        instructor,
        onOpenMobileNav() {},
        navId: "drawer",
        ...props,
      }),
    );

  it("wires the menu button to the drawer it opens", () => {
    const closed = header().match(/<button[^>]*aria-controls="drawer"[^>]*>/);
    expect(closed).not.toBeNull();
    expect(closed[0]).toContain('aria-expanded="false"');
    expect(closed[0]).toContain('aria-label="Dashboard.menu"');
    expect(header(true, { navOpen: true })).toContain('aria-expanded="true"');
  });

  it("drops the search box for both roles", () => {
    expect(header(true)).not.toContain('data-widget="search"');
    expect(header(false)).not.toContain('data-widget="search"');
  });

  it("keeps the bell, create menu, language, theme and avatar", () => {
    const out = header(true);
    for (const w of ["bell", "create", "language", "theme"])
      expect(out).toContain(`data-widget="${w}"`);
    expect(out).toContain('aria-label="Salman"');
  });

  it("gives every icon control a 44px target", () => {
    const out = header(true);
    expect(out).toMatch(/data-widget="bell" class="[^"]*\bh-11 w-11\b/);
    expect(out).toMatch(/data-widget="language" class="[^"]*\bh-11 w-11\b/);
    expect(out).toMatch(/data-widget="theme" class="[^"]*\bh-11 w-11\b/);
    expect(out).toMatch(/aria-label="Dashboard\.menu"[^>]*h-11 w-11/);
  });
});

describe("StudentShell", () => {
  const shell = (props = {}) =>
    html(h(StudentShell, { ...user, ...props }, h("p", null, "page")));

  it("is a green surface with the four nav pills", () => {
    const out = shell();
    expect(out).toContain('data-surface="green"');
    expect(out).toContain("bg-surface-green");
    for (const href of [
      "/dashboard",
      "/dashboard/explore",
      "/dashboard/learning",
      "/dashboard/certificates",
    ])
      expect(linkTag(out, href)).toContain("min-h-11");
    expect(out).toContain("page");
  });

  it("marks My learning current on its pages with the gold pill", () => {
    at("/dashboard/learning");
    const out = shell();
    const tag = linkTag(out, "/dashboard/learning");
    expect(tag).toContain('aria-current="page"');
    expect(tag).toContain("bg-warm");
    expect(linkTag(out, "/dashboard")).not.toContain("aria-current");
  });

  it("has a closed menu button wired to the nav for small screens", () => {
    const out = shell();
    const button = out.match(/<button[^>]*aria-controls="([^"]+)"[^>]*>/);
    expect(button).not.toBeNull();
    expect(button[0]).toContain('aria-expanded="false"');
    expect(button[0]).toContain("h-11 w-11");
    // A stable name; aria-expanded carries the state.
    expect(button[0]).toContain('aria-label="Dashboard.menu"');
    expect(out).toContain(`id="${button[1]}"`);
  });

  it("starts with a skip link to the main content", () => {
    const out = shell();
    expect(out).toMatch(/<a[^>]*href="#main"/);
    expect(out).toContain('id="main"');
  });

  it("copes with an academy that has no name yet", () => {
    expect(() =>
      shell({ portal: { name: null, slug: "x", primaryColor: null } }),
    ).not.toThrow();
  });

  it("gives the bell, language and avatar 44px targets", () => {
    const out = shell();
    expect(out).toMatch(/data-widget="bell" class="[^"]*\bh-11 w-11\b/);
    expect(out).toMatch(/data-widget="language" class="[^"]*\bh-11 w-11\b/);
    expect(out).toMatch(/aria-label="Salman"[^>]*h-11 w-11/);
  });

  it("draws the edge under the bar, except where a page band follows", () => {
    at("/dashboard/explore/c1/enroll");
    expect(shell()).toContain(HORIZONTAL_TOOTH);
    for (const path of [
      "/dashboard",
      "/dashboard/learning",
      "/dashboard/learning/c1/plan",
      "/dashboard/explore",
      "/dashboard/explore/c1",
      "/dashboard/explore/c1/quizzes/q1",
      "/dashboard/certificates",
      "/dashboard/settings/profile",
    ]) {
      at(path);
      expect(shell()).not.toContain(HORIZONTAL_TOOTH);
    }
  });

  it("uses an academy colour that passes contrast", () => {
    const out = shell({
      portal: { name: "Blue", slug: "blue", primaryColor: "#1a237e" },
    });
    expect(out).toContain("background-color:#1a237e");
    expect(out).toContain("Dashboard.sidebar.poweredBy");
  });

  it("falls back to SANAD green when the academy colour fails contrast", () => {
    const out = shell({
      portal: { name: "Gold", slug: "gold", primaryColor: "#ec9027" },
    });
    expect(out).not.toContain("#ec9027");
    expect(out).toContain("bg-surface-green");
  });
});

describe("DashboardShell", () => {
  const shell = (props) =>
    html(
      h(
        DashboardShell,
        { userId: "u1", ...user, academy, ...props },
        h("p", null, "page"),
      ),
    );

  it("gives instructors the sidebar shell with live refresh", () => {
    const out = shell({ instructor: true });
    expect(out).toContain("<aside");
    expect(out).toContain('data-widget="live-refresh"');
    expect(out).toContain("data-live");
  });

  it("starts the instructor shell with a skip link to the main content", () => {
    const out = shell({ instructor: true });
    expect(out).toMatch(/<a[^>]*href="#main"/);
    expect(out).toContain('id="main"');
  });

  it("gives students the top-bar shell inside the live call provider", () => {
    at("/dashboard/explore/c1/enroll");
    const out = shell({ instructor: false });
    expect(out).not.toContain("<aside");
    expect(out).toContain(HORIZONTAL_TOOTH);
    expect(out).toContain("data-live");
  });

  it("gives instructors on an academy site the student shell", () => {
    const out = shell({
      instructor: true,
      portal: { name: "A", slug: "a", primaryColor: null },
    });
    expect(out).not.toContain("<aside");
  });

  it("keeps the bar's edge on an academy-site instructor's home (no band there)", () => {
    at("/dashboard");
    const portal = { name: "A", slug: "a", primaryColor: null };
    expect(shell({ instructor: true, portal })).toContain(HORIZONTAL_TOOTH);
    expect(shell({ instructor: false, portal })).not.toContain(
      HORIZONTAL_TOOTH,
    );
  });

  it("keeps the bar's edge on an academy-site instructor's settings", () => {
    at("/dashboard/settings/general");
    const portal = { name: "A", slug: "a", primaryColor: null };
    expect(shell({ instructor: true, portal })).toContain(HORIZONTAL_TOOTH);
  });
});

describe("StudentCourseShell", () => {
  const course = {
    id: "c1",
    title: "Lesson planning",
    academyName: "Modern Teaching",
    isEnrolled: true,
    progress: { percent: 40 },
  };
  const shell = (c = course) =>
    html(h(StudentCourseShell, { course: c }, h("p", null, "body")));

  it("is a green band with a horizontal edge", () => {
    at("/dashboard/learning/c1");
    const out = shell();
    expect(out).toContain('data-surface="green"');
    expect(out).toContain(HORIZONTAL_TOOTH);
    expect(out).toContain("<h1");
  });

  it("shows progress as a bar on green plus text", () => {
    const out = shell();
    expect(out).toContain('role="progressbar"');
    expect(out).toContain('aria-valuenow="40"');
    expect(out).toContain("bg-green-deep");
    expect(out).toContain("StudentAI.shell.progress");
  });

  it("has a back link in on-green text with an RTL-mirrored arrow", () => {
    const out = shell();
    expect(linkTag(out, "/dashboard/learning")).toContain("text-on-green");
    // The back arrow itself (not the edge, which also mirrors).
    expect(out).toMatch(
      /<svg[^>]*class="[^"]*lucide-arrow-left[^"]*rtl:-scale-x-100/,
    );
  });

  it("uses 44px pill tabs on green, the current one a white pill (60:263)", () => {
    at("/dashboard/learning/c1/flashcards");
    const out = shell();
    const tag = linkTag(out, "/dashboard/learning/c1/flashcards");
    expect(tag).toContain('aria-current="page"');
    expect(tag).toContain("bg-white");
    expect(tag).toContain("min-h-11");
    // Wraps at 320px instead of scrolling sideways (1.4.10).
    expect(out).toMatch(
      /<nav[^>]*aria-label="StudentAI\.shell\.tabsLabel"[^>]*flex-wrap/,
    );
    expect(linkTag(out, "/dashboard/learning/c1")).not.toContain(
      "aria-current",
    );
  });
});

describe("CourseShell (instructor)", () => {
  const course = {
    id: "c1",
    title: "Lesson planning",
    description: "",
    category: "Teaching",
    price: 0,
    status: "published",
    createdAt: "2026-10-04T00:00:00Z",
    studentCount: 6,
    materialCount: 5,
    quizCount: 2,
  };
  const shell = () => html(h(CourseShell, { course }, h("p", null, "body")));

  it("uses 44px pill tabs with aria-current", () => {
    at("/dashboard/courses/c1/quizzes");
    const out = shell();
    const tag = linkTag(out, "/dashboard/courses/c1/quizzes");
    expect(tag).toContain('aria-current="page"');
    expect(tag).toContain("min-h-11");
    expect(linkTag(out, "/dashboard/courses/c1")).not.toContain("aria-current");
  });

  it("ends the header with the 3px ink rule and links to the student view", () => {
    const out = shell();
    expect(out).toContain("border-b-[3px]");
    expect(linkTag(out, "/dashboard/learning/c1")).not.toBe("");
    expect(out).toContain("CourseShell.viewAsStudent");
  });

  it("puts a single h1 on the page", () => {
    expect(shell().match(/<h1/g)).toHaveLength(1);
  });
});

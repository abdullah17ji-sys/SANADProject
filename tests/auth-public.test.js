import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next-intl", () => ({
  useTranslations: (ns) => {
    const t = (key, vals) =>
      vals ? `${ns}.${key}(${Object.values(vals).join(",")})` : `${ns}.${key}`;
    t.raw = (key) => `${ns}.${key}`;
    return t;
  },
  useLocale: () => "en",
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace() {}, refresh() {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/login",
}));
vi.mock("next/image", () => ({
  default: ({ alt, src }) => h("img", { alt, src }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/locale-provider", () => ({
  useLocaleSwitcher: () => ({ locale: "en", setLocale() {} }),
}));
vi.mock("@/components/home/header", () => ({
  LanguageMenu: ({ triggerClassName }) =>
    h("button", { "data-widget": "language", className: triggerClassName }),
}));

const { AuthSplitLayout } = await import("@/components/auth/auth-split-layout");
const { LoginForm } = await import("@/components/auth/login-form");
const { CodeBoxes, codeBoxCount } =
  await import("@/components/auth/code-boxes");
const { tileWord } = await import("@/lib/academies/tile-word");
const { AcademyPublicView } =
  await import("@/app/a/[slug]/academy-public-view");

import en from "@/lib/i18n/messages/en.json";
import ar from "@/lib/i18n/messages/ar.json";

const html = (el) => renderToStaticMarkup(el);
const VERTICAL_TOOTH = "M0 0H14V6H21V12H28V24H21V30H14V36H0Z";
const HORIZONTAL_TOOTH = "M0 0V14H6V21H12V28H24V21H30V14H36V0Z";
const linkTag = (out, href) =>
  out.match(
    new RegExp(`<a[^>]*href="${href.replace(/[/?]/g, "\\$&")}"[^>]*>`),
  )?.[0] ?? "";

describe("AuthSplitLayout", () => {
  const layout = (props = {}) =>
    html(h(AuthSplitLayout, props, h("p", null, "form")));

  it("is a SANAD green panel with the vertical stepped edge", () => {
    const out = layout();
    expect(out).toMatch(/<aside[^>]*data-surface="green"/);
    expect(out).toContain("bg-surface-green");
    expect(out).toContain(VERTICAL_TOOTH);
    expect(out).not.toContain("bg-[#101826]");
    expect(out).toContain("form");
  });

  it("shows the panel headline and the legal line", () => {
    const out = layout();
    expect(out).toContain("Auth.panels.default.headline");
    expect(out).toContain("Auth.legal");
  });

  it("gives phones a green band with a horizontal edge instead of no panel", () => {
    const out = layout();
    expect(out).toMatch(
      /class="[^"]*\blg:hidden\b[^"]*"[^>]*data-surface="green"|data-surface="green"[^>]*class="[^"]*\blg:hidden\b/,
    );
    expect(out).toContain(HORIZONTAL_TOOTH);
  });

  it("tints an academy's panel only with a readable brand colour", () => {
    const academy = { name: "Academy", description: null, logoUrl: null };
    expect(
      layout({
        variant: "student",
        academy: { ...academy, primaryColor: "#6a1b9a" },
      }),
    ).toContain("background-color:#6a1b9a");
    const fallback = layout({
      variant: "student",
      academy: { ...academy, primaryColor: "#1565c0" },
    });
    expect(fallback).not.toContain("background-color:#1565c0");
    expect(fallback).toContain("bg-surface-green");
  });

  it("copes with an academy that has no name yet", () => {
    expect(() =>
      layout({ academy: { name: null, primaryColor: null } }),
    ).not.toThrow();
  });
});

describe("LoginForm (contact step)", () => {
  const form = (props = {}) => html(h(LoginForm, props));

  it("has one big heading: Sign in on /login, the door's title on /join", () => {
    const out = form();
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toMatch(/<h1[^>]*font-display[^>]*>Auth\.signInTitle</);
    expect(form({ role: "student" })).toMatch(
      /<h1[^>]*>Auth\.roles\.student\.title</,
    );
  });

  it("puts an ink rule under the subtitle", () => {
    expect(form()).toMatch(/border-b-\[3px\] border-ink/);
  });

  it("uses 44px pill controls: Google outline, channel switch, green submit", () => {
    const out = form();
    const google = out.match(/<button[^>]*>[^]*?Auth\.continueWithGoogle/)[0];
    expect(google).toContain("rounded-full");
    expect(google).toContain("min-h-11");
    expect(out).toMatch(/aria-pressed="true"[^>]*class="[^"]*\bbg-ink\b/);
    expect(out).toMatch(/type="submit"[^>]*class="[^"]*bg-surface-green/);
    expect(out).toContain("Auth.getCodeBy");
  });

  it("drops the password link and keeps Create an account on /login", () => {
    const out = form();
    expect(out).not.toContain("/forgot-password");
    expect(linkTag(out, "/register")).not.toBe("");
  });
});

describe("Code boxes", () => {
  it("shows at least 4 boxes and grows with the code up to 8", () => {
    expect(codeBoxCount(0)).toBe(4);
    expect(codeBoxCount(3)).toBe(4);
    expect(codeBoxCount(4)).toBe(4);
    expect(codeBoxCount(5)).toBe(5);
    expect(codeBoxCount(8)).toBe(8);
    expect(codeBoxCount(12)).toBe(8);
  });

  it("draws one hidden-from-readers box per digit, left to right", () => {
    const out = html(h(CodeBoxes, { value: "481", focused: true }));
    expect(out).toMatch(
      /^<div[^>]*aria-hidden="true"[^>]*dir="ltr"|^<div[^>]*dir="ltr"[^>]*aria-hidden="true"/,
    );
    expect(out.match(/data-box/g)).toHaveLength(4);
    expect(out).toContain(">4<");
    expect(out).toContain(">1<");
    // The next empty box is the active one while the input has focus.
    expect(out).toMatch(
      /data-box="3"[^>]*data-active="true"|data-active="true"[^>]*data-box="3"/,
    );
  });
});

describe("tileWord", () => {
  it("takes the first word of the category, then of the title", () => {
    expect(tileWord({ category: "التخطيط التربوي", title: "x" })).toBe(
      "التخطيط",
    );
    expect(tileWord({ category: "", title: "Lesson planning basics" })).toBe(
      "Lesson",
    );
    expect(tileWord({ category: null, title: "  " })).toBe("");
  });
});

describe("AcademyPublicView", () => {
  const academy = {
    name: "Modern Teaching",
    description: "Short courses for teachers.",
    logoUrl: null,
    coverUrl: null,
    primaryColor: null,
    mode: "public",
    maintenance: false,
    courses: [
      {
        id: "c1",
        title: "Planning",
        description: "d",
        category: "Planning skills",
        price: 0,
      },
      {
        id: "c2",
        title: "Classroom",
        description: "d",
        category: null,
        price: 199,
      },
    ],
  };
  const view = (props = {}) =>
    html(
      h(AcademyPublicView, {
        academy,
        loginHref: "/join/student",
        coursesBase: "/a/modern/courses",
        ...props,
      }),
    );

  it("opens with a green band holding the name, gold rule and stats", () => {
    const out = view();
    expect(out).toMatch(/data-surface="green"/);
    expect(out).toMatch(/<h1[^>]*>Modern Teaching</);
    expect(out).toContain("border-warm");
    expect(out).toContain("Academy.public.onSanad");
    expect(out).toContain("Academy.public.statCourses");
  });

  it("has a white Sign in pill to the student door, only when signed out", () => {
    const out = view({ joinHref: "/join/student" });
    expect(linkTag(out, "/join/student")).toContain("min-h-11");
    expect(out).toMatch(/href="\/join\/student"[^>]*>Academy\.public\.signIn</);
    expect(linkTag(view(), "/join/student")).toBe("");
  });

  it("keeps the course count plural in step across both languages", () => {
    for (const messages of [en, ar]) {
      const meta = messages.Academy.public.coursesMeta;
      expect(meta).toMatch(/^\{count, plural, .*other \{[^}]*\}\}/);
      expect(meta).toContain("{free}");
    }
  });

  it("labels free courses Join free and paid ones View course", () => {
    const out = view();
    expect(out).toMatch(
      /href="\/a\/modern\/courses\/c1"[^>]*>Academy\.public\.joinFree</,
    );
    expect(out).toMatch(
      /href="\/a\/modern\/courses\/c2"[^>]*>Academy\.public\.viewCourse</,
    );
  });

  it("puts the big word on each course tile", () => {
    const out = view();
    // The word sits in the decorative (aria-hidden) span, not just the title.
    expect(out).toMatch(/aria-hidden="true"[^>]*>Planning</);
    expect(out).toMatch(/aria-hidden="true"[^>]*>Classroom</);
  });

  it("shows a clearly labelled sample certificate", () => {
    expect(view()).toContain("Academy.public.certSample");
  });

  it("keeps the preview notice without warning-coloured text", () => {
    const out = view({ academy: { ...academy, mode: "preview" } });
    expect(out).toContain("Academy.public.previewTitle");
    expect(out).not.toMatch(/\btext-warning\b/);
  });
});

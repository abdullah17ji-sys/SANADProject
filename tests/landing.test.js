import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";

// The landing page reads copy and locale from hooks; stub them so the markup is plain.
vi.mock("next-intl", () => ({
  useTranslations: (ns) => {
    const t = (key, vals) =>
      vals ? `${ns}.${key}(${Object.values(vals).join(",")})` : `${ns}.${key}`;
    t.raw = (key) => `${ns}.${key}`;
    return t;
  },
  useLocale: () => "en",
}));
vi.mock("next/image", () => ({
  default: ({ alt, src, className }) => h("img", { alt, src, className }),
}));
vi.mock("@/components/locale-provider", () => ({
  useLocaleSwitcher: () => ({ locale: "en", setLocale() {} }),
}));
vi.mock("@/components/theme-provider", () => ({
  useTheme: () => ({ theme: "light", toggleTheme() {} }),
}));
vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ user: null, loading: false, signOut() {} }),
}));

const { default: Home } = await import("@/app/page");
const { Header } = await import("@/components/home/header");
const { Footer } = await import("@/components/home/footer");

import en from "@/lib/i18n/messages/en.json";
import ar from "@/lib/i18n/messages/ar.json";

const html = (el) => renderToStaticMarkup(el);
const page = () => html(h(Home));
const VERTICAL_TOOTH = "M0 0H14V6H21V12H28V24H21V30H14V36H0Z";
const count = (out, re) => (out.match(re) ?? []).length;
const tagsWith = (out, tag, needle) =>
  (out.match(new RegExp(`<${tag}\\b[^>]*>`, "g")) ?? []).filter((t) =>
    t.includes(needle),
  );

afterEach(() => {
  delete process.env.NEXT_PUBLIC_ROOT_DOMAIN;
});

describe("landing page structure", () => {
  it("has one h1 holding the eyebrow and the academy address", () => {
    const out = page();
    expect(count(out, /<h1\b/g)).toBe(1);
    const h1 = out.slice(out.indexOf("<h1"), out.indexOf("</h1>"));
    expect(h1).toContain("Home.hero.eyebrow");
    expect(h1).toContain("yourname");
    expect(h1).toContain(".sanad.app");
    // A word boundary between the eyebrow and the address in the accessible name.
    expect(h1).toMatch(/Home\.hero\.eyebrow<\/span> <span/);
  });

  it("starts with a skip link to a focusable main", () => {
    const out = page();
    expect(out.indexOf('href="#main"')).toBeLessThan(out.indexOf("<header"));
    expect(out).toContain("Dashboard.skipToContent");
    expect(out).toMatch(/<main[^>]*id="main"[^>]*tabindex="-1"/);
  });

  it("uses header, nav, main and footer landmarks", () => {
    const out = page();
    for (const tag of ["header", "nav", "main", "footer"]) {
      expect(out).toMatch(new RegExp(`<${tag}\\b`));
    }
  });

  it("marks every green band so focus rings turn white", () => {
    const out = page();
    expect(count(out, /data-surface="green"/g)).toBeGreaterThanOrEqual(4);
    expect(tagsWith(out, "header", "bg-surface-green")[0]).toContain(
      'data-surface="green"',
    );
  });

  it("sends both create-academy CTAs to /join/instructor at 44px", () => {
    const out = page();
    const ctas = tagsWith(out, "a", 'href="/join/instructor"');
    expect(ctas).toHaveLength(2);
    for (const a of ctas) expect(a).toContain("min-h-11");
    expect(count(out, /Home\.hero\.cta/g)).toBe(2);
  });

  it("keeps the content creator login link to /login", () => {
    const out = page();
    expect(out).toMatch(/<a[^>]*href="\/login"[^>]*>[^]*?Home\.creatorLogin/);
    expect(tagsWith(out, "a", 'href="/terms"').length).toBeGreaterThan(0);
  });

  it("has no tiny text classes, middle dots or en/em dashes", () => {
    const out = page();
    expect(out).not.toMatch(/text-\[(9|10|11|12|13)(\.\d+)?px\]/);
    expect(out).not.toMatch(/[·–—]/);
  });

  it("draws the stepped edge beside the study plan poster", () => {
    expect(page()).toContain(VERTICAL_TOOTH);
  });
});

describe("hero academy preview", () => {
  it("is decorative and never says Buy", () => {
    const out = page();
    expect(tagsWith(out, "div", "data-preview")[0]).toContain(
      'aria-hidden="true"',
    );
    expect(out).toContain("Home.hero.preview.join");
    expect(out).toContain("Home.hero.preview.viewCourse");
    expect(out).toContain("Home.hero.preview.certTitle");
    expect(out).not.toMatch(/\bBuy\b|preview\.buy/);
  });

  it("shows the configured root domain instead of sanad.app", () => {
    process.env.NEXT_PUBLIC_ROOT_DOMAIN = "example.org:3000";
    const out = page();
    expect(out).toContain(".example.org");
    expect(out).not.toContain(".example.org:3000");
    expect(out).not.toContain(".sanad.app");
  });
});

describe("study plan section", () => {
  it("labels tasks with the product's own plan kinds", () => {
    const out = page();
    for (const kind of ["material", "quiz", "flashcards", "live"]) {
      expect(out).toContain(`StudentAI.plan.kinds.${kind}`);
    }
    expect(out).toContain("StudentAI.plan.title");
    expect(out).toContain("StudentAI.plan.restDay");
  });

  it("captions the calendar as an example in a figure", () => {
    const out = page();
    expect(out).toMatch(/<figure\b/);
    expect(out).toMatch(/<figcaption[^>]*>Home\.plan\.caption<\/figcaption>/);
    expect(en.Home.plan.caption).not.toMatch(/real/i);
    expect(en.Home.plan.caption).toMatch(/example/i);
  });
});

describe("teacher steps", () => {
  it("renders three numbered steps as h3s under an h2", () => {
    const out = page();
    expect(out).toMatch(/<h2[^>]*>Home\.steps\.title<\/h2>/);
    for (const n of [1, 2, 3]) {
      expect(out).toMatch(new RegExp(`<h3[^>]*>Home\\.steps\\.s${n}Title`));
    }
  });
});

describe("header", () => {
  it("keeps a closed mobile menu out of the tab order", () => {
    const out = html(h(Header));
    expect(out).toMatch(/aria-expanded="false"/);
    expect(out).toMatch(/<div[^>]*inert=""/);
    const panelId = out.match(/aria-controls="([^"]+)"/)?.[1];
    expect(panelId).toBeTruthy();
    expect(out).toContain(`id="${panelId}"`);
    expect(out).toContain("overflow-y-auto");
  });

  it("links an academy's student login on academy pages", () => {
    const out = html(h(Header, { studentLoginHref: "/login?as=student" }));
    expect(out).toContain("Home.studentLogin");
    expect(out).toContain('href="/login?as=student"');
    expect(out).not.toContain("bg-surface-green");
  });

  it("gives every header control a 44px target", () => {
    const out = html(h(Header, { surface: "green" }));
    const login = tagsWith(out, "a", 'href="/login"')[0];
    expect(login).toContain("min-h-11");
    expect(tagsWith(out, "button", "data-mobile-menu")[0]).toContain(
      "min-h-11",
    );
  });
});

describe("footer", () => {
  it("has the tagline and no links to routes that don't exist", () => {
    const out = html(h(Footer));
    expect(out).toContain("Home.footer.tagline");
    const routes = [
      "/terms",
      "/blog",
      "/faq",
      "/guide",
      "/about",
      "/privacy",
      "/contact",
    ];
    for (const missing of routes) {
      expect(fs.existsSync(`src/app${missing}/page.js`)).toBe(false);
      expect(out).not.toContain(`href="${missing}"`);
    }
    expect(out).not.toMatch(/<form\b/);
  });
});

describe("Home messages", () => {
  const keys = (o, p = "") =>
    Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? keys(v, `${p}${k}.`)
        : [`${p}${k}`],
    );

  it("have the same keys in English and Arabic", () => {
    expect(keys(ar.Home).sort()).toEqual(keys(en.Home).sort());
  });

  it("drop the old mock-up, newsletter and link groups", () => {
    for (const m of [en, ar]) {
      expect(m.Home.hero.mockup).toBeUndefined();
      expect(m.Home.footer.newsletter).toBeUndefined();
      expect(m.Home.footer.groups).toBeUndefined();
    }
  });

  it("make no card or payment claims", () => {
    expect(en.Home.closing.note).not.toMatch(/card/i);
    expect(ar.Home.closing.note).not.toContain("بطاقة");
  });

  it("use no middle dots or en/em dashes", () => {
    for (const m of [en, ar]) {
      expect(JSON.stringify(m.Home)).not.toMatch(/[·–—]/);
    }
  });

  it("keeps English copy in English (only the language switch is Arabic)", () => {
    const { toggle, ...rest } = en.Home;
    expect(toggle).toBe("العربية");
    expect(JSON.stringify(rest)).not.toMatch(/[\u0600-\u06FF]/);
  });
});

describe("Latin address looks the same in both languages", () => {
  it("marks the academy address and preview names lang=en", () => {
    const out = page();
    expect(out).toMatch(/<span dir="ltr" lang="en" class="[^"]*font-display/);
    expect(count(out, /lang="en"[^>]*>\s*(<b[^>]*>)?yourname/g)).toBe(3);
  });
});

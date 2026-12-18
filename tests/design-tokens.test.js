import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  lightVars,
  darkVars,
  typeScale,
  radii,
  contrastRatio,
  hslTripletToHex,
} from "@/lib/design/tokens";

// The working copy may have CRLF endings (core.autocrlf), so normalise once.
const css = readFileSync(
  new URL("../src/app/globals.css", import.meta.url),
  "utf8",
).replace(/\r\n/g, "\n");
const layout = readFileSync(
  new URL("../src/app/layout.js", import.meta.url),
  "utf8",
);

/** The `--name: value;` pairs declared in the first block opened by `selector {`. */
function blockVars(selector) {
  const start = css.indexOf(`\n${selector} {`);
  if (start === -1) throw new Error(`no ${selector} block`);
  const body = css
    .slice(start, css.indexOf("\n}", start))
    .replace(/\/\*[\s\S]*?\*\//g, "");
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [
      m[1],
      m[2].trim(),
    ]),
  );
}

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#12543e", "#12543e")).toBeCloseTo(1, 5);
  });
});

describe("hslTripletToHex", () => {
  it("converts the `H S% L%` triplets used in globals.css", () => {
    expect(hslTripletToHex("0 0% 100%")).toBe("#ffffff");
    expect(hslTripletToHex("0 0% 0%")).toBe("#000000");
    expect(hslTripletToHex("120 100% 25%")).toBe("#008000");
    expect(hslTripletToHex("360 100% 50%")).toBe("#ff0000");
  });

  it("wraps negative hues", () => {
    expect(hslTripletToHex("-120 100% 50%")).toBe(
      hslTripletToHex("240 100% 50%"),
    );
  });

  it("throws on malformed input instead of returning NaN", () => {
    expect(() => hslTripletToHex("bogus")).toThrow();
    expect(() => hslTripletToHex("120,100%,25%")).toThrow();
  });
});

// Text needs 4.5:1 (WCAG 1.4.3); borders, tracks and focus rings need 3:1 (1.4.11).
const TEXT = 4.5;
const UI = 3;
const pairs = (v) => [
  ["ink on paper", v["--ink"], v["--paper"], TEXT],
  ["ink on raised", v["--ink"], v["--paper-raised"], TEXT],
  ["ink-soft on paper", v["--ink-soft"], v["--paper"], TEXT],
  ["ink-muted on paper", v["--ink-muted"], v["--paper"], TEXT],
  ["ink-muted on sunken", v["--ink-muted"], v["--paper-sunken"], TEXT],
  ["ink-faint on raised", v["--ink-faint"], v["--paper-raised"], TEXT],
  ["gold text on paper", v["--gold-text"], v["--paper"], TEXT],
  ["gold text on raised", v["--gold-text"], v["--paper-raised"], TEXT],
  ["primary text on paper", v["--primary"], v["--paper"], TEXT],
  ["primary button label", v["--primary-foreground"], v["--primary"], TEXT],
  ["secondary label", v["--secondary-foreground"], v["--secondary"], TEXT],
  ["ink-faint on sunken", v["--ink-faint"], v["--paper-sunken"], TEXT],
  ["gold text on sunken", v["--gold-text"], v["--paper-sunken"], TEXT],
  ["gold text on warm-soft", v["--gold-text"], v["--warm-soft"], TEXT],
  ["label on gold", v["--warm-foreground"], v["--warm"], TEXT],
  ["mint text on green", v["--on-green"], v["--surface-green"], TEXT],
  ["mint text on green track", v["--on-green"], v["--green-deep"], TEXT],
  ["white text on green", "#fefefe", v["--surface-green"], TEXT],
  ["white text on dark card", "#fefefe", v["--surface-dark"], TEXT],
  ...["success", "danger", "destructive", "info"].flatMap((s) => [
    [`${s} text on paper`, v[`--${s}`], v["--paper"], TEXT],
    [`${s} text on raised`, v[`--${s}`], v["--paper-raised"], TEXT],
    [`${s} text on sunken`, v[`--${s}`], v["--paper-sunken"], TEXT],
    [`${s} label on fill`, v[`--${s}-foreground`], v[`--${s}`], TEXT],
  ]),
  // Warning is a fill only; warning text uses --gold-text.
  ["warning label on fill", v["--warning-foreground"], v["--warning"], TEXT],
  ["control border on sunken", v["--border-strong"], v["--paper-sunken"], UI],
  [
    "control border on primary-soft",
    v["--border-strong"],
    v["--primary-soft"],
    UI,
  ],
  ["control border on paper", v["--border-strong"], v["--paper"], UI],
  ["control border on raised", v["--border-strong"], v["--paper-raised"], UI],
  ["gold fill on green track", v["--warm"], v["--green-deep"], UI],
  ["focus ring on paper", v["--focus-ring"], v["--paper"], UI],
  ["focus ring on raised", v["--focus-ring"], v["--paper-raised"], UI],
  ["white focus ring on green", "#fefefe", v["--surface-green"], UI],
  ["white focus ring on dark card", "#fefefe", v["--surface-dark"], UI],
];

describe.each([
  ["light", lightVars],
  ["dark", darkVars],
])("%s palette contrast", (_mode, vars) => {
  it.each(pairs(vars))("%s", (name, fg, bg, min) => {
    expect(fg, name).toMatch(/^#[0-9a-f]{6}$/);
    expect(bg, name).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrastRatio(fg, bg), name).toBeGreaterThanOrEqual(min);
  });
});

// Deliberate pin: these values come from the Figma a11y pass (review section 0).
describe("applied Figma a11y fixes", () => {
  it("keeps the exact values from the review", () => {
    expect(lightVars["--gold-text"]).toBe("#914512");
    expect(lightVars["--on-green"]).toBe("#dbf0e6");
    expect(lightVars["--border-strong"]).toBe("#7f8d88");
    expect(lightVars["--green-deep"]).toBe("#0b3a2a");
    expect(lightVars["--focus-ring"]).toBe("#141f1b");
    expect(lightVars["--surface-green"]).toBe("#12543e");
    expect(lightVars["--warm"]).toBe("#ec9027");
  });
});

describe("type scale", () => {
  it("has 14px as its smallest size and 16px for body", () => {
    expect(Math.min(...Object.values(typeScale))).toBe(14);
    expect(typeScale.base).toBe(16);
  });

  it("uses whole pixel sizes only", () => {
    for (const px of Object.values(typeScale))
      expect(Number.isInteger(px)).toBe(true);
  });
});

describe("radii", () => {
  it("are exactly 8, 16, 24 and pill", () => {
    expect(radii).toEqual({ sm: 8, md: 16, lg: 24, pill: 9999 });
  });
});

describe("globals.css matches tokens.js", () => {
  it.each([
    [":root", lightVars],
    [".dark", darkVars],
  ])("%s declares every token colour", (selector, vars) => {
    const declared = blockVars(selector);
    for (const [name, hex] of Object.entries(vars)) {
      expect(declared[name], `${selector} ${name}`).toBeDefined();
      expect(hslTripletToHex(declared[name]), `${selector} ${name}`).toBe(hex);
    }
  });

  it("maps every Tailwind text size onto the scale", () => {
    const theme = blockVars("@theme inline");
    const sizes = Object.entries(theme).filter(([k]) =>
      /^--text-[a-z0-9]+$/.test(k),
    );
    expect(sizes.length).toBeGreaterThanOrEqual(13);
    const allowed = new Set(Object.values(typeScale));
    for (const [name, value] of sizes) {
      expect(value, name).toMatch(/^\d*\.?\d+rem$/);
      const px = Number.parseFloat(value) * 16;
      expect(allowed.has(px), `${name} = ${value}`).toBe(true);
    }
  });

  it("maps every Tailwind radius onto the 4 radii", () => {
    const theme = blockVars("@theme inline");
    const radiusVars = Object.entries(theme).filter(([k]) =>
      k.startsWith("--radius-"),
    );
    expect(radiusVars.length).toBeGreaterThanOrEqual(8);
    const allowed = new Set([
      "var(--radius-sm)",
      "var(--radius-md)",
      "var(--radius-lg)",
      "var(--radius-pill)",
    ]);
    for (const [name, value] of radiusVars)
      expect(allowed.has(value), `${name} = ${value}`).toBe(true);
  });

  it("defines the 4 radii in :root", () => {
    const root = blockVars(":root");
    expect(root["--radius-sm"]).toBe(`${radii.sm / 16}rem`);
    expect(root["--radius-md"]).toBe(`${radii.md / 16}rem`);
    expect(root["--radius-lg"]).toBe(`${radii.lg / 16}rem`);
    expect(root["--radius-pill"]).toBe(`${radii.pill}px`);
  });

  it("no longer loads the old fonts", () => {
    expect(css).not.toMatch(/IBM Plex|Instrument Serif|fonts\.googleapis/);
  });

  it("ties the surface focus colours to the tokens", () => {
    const light = css.match(
      /\[data-surface="light"\]\s*{[^}]*--focus-color:\s*(#[0-9a-f]{6})/,
    );
    expect(light?.[1]).toBe(lightVars["--focus-ring"]);
    expect(css).toMatch(
      /:root\s*{[^}]*--focus-color:\s*hsl\(var\(--focus-ring\)\)/,
    );
  });

  it("keeps Arabic display type at a 1.4 line height or more", () => {
    const rule = css.match(
      /\n:where\(\[dir="rtl"\], :lang\(ar\)\)\s*:is\(h1, h2, h3, h4, \.font-display\)(?::not\(:lang\(en\)\))?\s*{([^}]*)}/,
    );
    expect(rule).not.toBeNull();
    expect(
      Number(rule[1].match(/line-height:\s*([\d.]+)/)[1]),
    ).toBeGreaterThanOrEqual(1.4);
  });

  it("handles forced-colors mode", () => {
    expect(css).toMatch(
      /@media \(forced-colors: active\)[\s\S]*:focus-visible[\s\S]*Highlight/,
    );
  });

  it("draws a 2px focus ring with a 2px offset on :focus-visible", () => {
    const rule = css.match(/\n:focus-visible\s*{([^}]*)}/);
    expect(rule).not.toBeNull();
    expect(rule[1]).toMatch(/outline:\s*2px solid var\(--focus-color\)/);
    expect(rule[1]).toMatch(/outline-offset:\s*2px/);
    expect(css).toMatch(
      /\[data-surface="green"\],\s*\[data-surface="dark"\]\s*{[^}]*--focus-color:\s*#fefefe/,
    );
  });
});

describe("layout.js fonts", () => {
  // next/font appends a metric-matched local Arial fallback to each family, and
  // Turbopack ignores adjustFontFallback: false. Arial has Arabic glyphs, so if it came
  // right after the Latin-only Host Grotesk, Arabic text in English pages would render
  // in Arial. The stacks name Host Grotesk first, then the Arabic font, then the var.
  it("puts the Arabic font before Host Grotesk's generated fallback", () => {
    const theme = blockVars("@theme inline");
    expect(theme["--font-sans"]).toMatch(
      /^"Host Grotesk",\s*var\(--font-readex-pro\),\s*var\(--font-host-grotesk\)/,
    );
    expect(theme["--font-display"]).toMatch(
      /^"Host Grotesk",\s*var\(--font-alexandria\),\s*var\(--font-host-grotesk\)/,
    );
  });

  it("loads Host Grotesk, Alexandria and Readex Pro through next/font", () => {
    for (const [loader, variable] of [
      ["Host_Grotesk", "--font-host-grotesk"],
      ["Readex_Pro", "--font-readex-pro"],
      ["Alexandria", "--font-alexandria"],
      ["Geist_Mono", "--font-geist-mono"],
    ]) {
      expect(layout).toMatch(
        new RegExp(`${loader}\\(\\{\\s*variable: "${variable}"`),
      );
      expect(css, variable).toContain(`var(${variable})`);
    }
  });
});

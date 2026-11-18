/**
 * Visual theme derived from the academy brand (pure). Every scene reads colors and fonts from here
 * so a brand change restyles the whole video consistently.
 */
import { alpha, contrastRatio, isDark, mix, readableOn } from "./lib/color.js";

export const FONT_NAMES = {
  latin: "Inter",
  arabic: "Cairo",
  mono: "JetBrains Mono",
};

/** Design space: every scene is laid out at 1920x1080 and scaled to the composition size. */
export const STAGE = { width: 1920, height: 1080 };

/** Content safe area inside the stage (leaves room for captions + lower third). */
export const SAFE = { x: 150, top: 96, bottom: 820 };
SAFE.width = STAGE.width - SAFE.x * 2;
SAFE.height = SAFE.bottom - SAFE.top;

const DEFAULT_BRAND = {
  primaryColor: "#1f5c4a",
  accentColor: "#e8b04b",
  backgroundColor: "#f6f3ec",
  textColor: "#16201c",
};

function quoteFamily(name) {
  const clean = String(name ?? "")
    .replace(/["\\;{}<>]/g, "")
    .trim();
  return clean ? `"${clean}"` : "";
}

export function buildTheme(brand = {}, { language = "en", direction } = {}) {
  const primary = brand.primaryColor || DEFAULT_BRAND.primaryColor;
  const accent = brand.accentColor || DEFAULT_BRAND.accentColor;
  const bg = brand.backgroundColor || DEFAULT_BRAND.backgroundColor;
  const dark = isDark(bg);
  let text = brand.textColor || DEFAULT_BRAND.textColor;
  if (contrastRatio(text, bg) < 4.5)
    text = readableOn(bg, [
      text,
      dark ? "#f7f5ef" : "#14201b",
      dark ? "#ffffff" : "#000000",
    ]);

  const rtl = (direction ?? (language === "ar" ? "rtl" : "ltr")) === "rtl";
  const brandFamily = quoteFamily(brand.fontFamily);
  const scriptFirst =
    language === "ar"
      ? `"${FONT_NAMES.arabic}", "${FONT_NAMES.latin}"`
      : `"${FONT_NAMES.latin}", "${FONT_NAMES.arabic}"`;
  const sans = `${brandFamily ? `${brandFamily}, ` : ""}${scriptFirst}, system-ui, -apple-system, "Segoe UI", sans-serif`;

  // Accent used for text/lines on the background must stay legible: darken/lighten if needed.
  const accentInk =
    contrastRatio(accent, bg) >= 2.6
      ? accent
      : mix(accent, dark ? "#ffffff" : "#000000", 0.35);
  const primaryInk =
    contrastRatio(primary, bg) >= 3
      ? primary
      : mix(primary, dark ? "#ffffff" : "#000000", 0.4);

  return {
    language,
    rtl,
    direction: rtl ? "rtl" : "ltr",
    dark,
    colors: {
      bg,
      text,
      textMuted: mix(text, bg, 0.38),
      textFaint: mix(text, bg, 0.62),
      primary,
      primaryInk,
      onPrimary: readableOn(primary, ["#ffffff", "#0f1512"]),
      primarySoft: mix(primary, bg, 0.88),
      accent,
      accentInk,
      onAccent: readableOn(accent, ["#16201c", "#ffffff"]),
      accentSoft: mix(accent, bg, 0.78),
      surface: dark ? mix(bg, "#ffffff", 0.07) : mix(bg, "#ffffff", 0.7),
      surfaceStrong: dark ? mix(bg, "#ffffff", 0.12) : "#ffffff",
      border: alpha(text, dark ? 0.16 : 0.1),
      shadow: dark
        ? "0 30px 80px rgba(0,0,0,0.45)"
        : `0 28px 70px ${alpha(mix(primary, "#000000", 0.5), 0.14)}`,
      codeBg: mix(mix(primary, "#0b0f0d", 0.82), "#000000", 0.1),
      codeText: "#e8ecef",
      grid: alpha(text, dark ? 0.08 : 0.06),
    },
    fonts: {
      display: sans,
      body: sans,
      mono: `"${FONT_NAMES.mono}", "SFMono-Regular", Consolas, "Liberation Mono", monospace`,
    },
    // Arabic script needs more line height and must never get letter-spacing (it breaks joining).
    lineHeight: language === "ar" ? 1.45 : 1.18,
    bodyLineHeight: language === "ar" ? 1.7 : 1.45,
    tracking: (em) => (language === "ar" ? "normal" : `${em}em`),
    radius: { lg: 40, md: 28, sm: 18 },
  };
}

/** Syntax colors on the code background. */
export const CODE_COLORS = {
  keyword: "#c792ea",
  string: "#c3e88d",
  number: "#f78c6c",
  comment: "#7f8c98",
  function: "#82aaff",
  type: "#ffcb6b",
  punct: "#89ddff",
  plain: "#e8ecef",
};

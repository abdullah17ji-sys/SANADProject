/**
 * SANAD bold redesign tokens (Figma "11 - Redesign", with the applied a11y fixes).
 * globals.css declares the same colours as HSL triplets; tests/design-tokens.test.js
 * keeps the two in step and checks every text and control pair for contrast.
 */
import { contrastRatio, hexToRgb } from "@/studio-video/lib/color";

export { contrastRatio };

// Light theme, matching the Figma bold frames.
export const lightVars = {
  "--paper": "#fbfcfb",
  "--paper-raised": "#fefefe",
  "--paper-sunken": "#f0f4f2",
  "--ink": "#141f1b",
  "--ink-soft": "#3a4a45",
  "--ink-muted": "#54635e",
  "--ink-faint": "#5f6e69",

  "--primary": "#12543e",
  "--primary-foreground": "#fefefe",
  "--primary-soft": "#edf8f3",
  "--secondary": "#edf8f3",
  "--secondary-foreground": "#12543e",
  "--muted": "#f0f4f2",
  "--muted-foreground": "#54635e",

  "--warm": "#ec9027",
  "--warm-foreground": "#141f1b",
  "--warm-soft": "#fef2dd",
  "--gold-text": "#914512",

  // Brand surfaces keep their colour in both themes.
  "--surface-green": "#12543e",
  "--green-deep": "#0b3a2a",
  "--on-green": "#dbf0e6",
  "--surface-dark": "#141f1b",

  // Status colours work as text and as fills. Warning is a fill only.
  "--success": "#1d7250",
  "--success-foreground": "#fefefe",
  "--warning": "#f59e0b",
  "--warning-foreground": "#141f1b",
  "--danger": "#c42121",
  "--danger-foreground": "#fefefe",
  "--destructive": "#c42121",
  "--destructive-foreground": "#fefefe",
  "--info": "#1466b8",
  "--info-foreground": "#fefefe",

  "--border": "#dce5e0",
  "--border-strong": "#7f8d88",
  "--input": "#7f8d88",
  "--focus-ring": "#141f1b",
};

// Dark theme: no Figma frames exist, so these are derived to pass the same checks.
export const darkVars = {
  "--paper": "#0f1714",
  "--paper-raised": "#17221e",
  "--paper-sunken": "#0b110f",
  "--ink": "#eef3f0",
  "--ink-soft": "#c9d4cf",
  "--ink-muted": "#a3b0aa",
  "--ink-faint": "#8f9c96",

  "--primary": "#5cc497",
  "--primary-foreground": "#0b1a14",
  "--primary-soft": "#16352a",
  "--secondary": "#16352a",
  "--secondary-foreground": "#9fdcbf",
  "--muted": "#17221e",
  "--muted-foreground": "#a3b0aa",

  "--warm": "#ec9027",
  "--warm-foreground": "#141f1b",
  "--warm-soft": "#2e2210",
  "--gold-text": "#f6bb6c",

  "--surface-green": "#12543e",
  "--green-deep": "#0b3a2a",
  "--on-green": "#dbf0e6",
  "--surface-dark": "#202c28",

  "--success": "#4cc38a",
  "--success-foreground": "#0b1a14",
  "--warning": "#f5a524",
  "--warning-foreground": "#141f1b",
  "--danger": "#f07070",
  "--danger-foreground": "#141f1b",
  "--destructive": "#f07070",
  "--destructive-foreground": "#141f1b",
  "--info": "#5aa2e6",
  "--info-foreground": "#141f1b",

  "--border": "#26332e",
  "--border-strong": "#7f8d88",
  "--input": "#7f8d88",
  "--focus-ring": "#fefefe",
};

/** Font sizes in px, keyed by Tailwind step. 14px is the floor for information text. */
export const typeScale = {
  xs: 14,
  sm: 14,
  base: 16,
  lg: 18,
  xl: 22,
  "2xl": 28,
  "3xl": 34,
  "4xl": 34,
  "5xl": 44,
  "6xl": 64,
  "7xl": 64,
  "8xl": 84,
  "9xl": 84,
};

/** Radii in px. Pill is any value large enough to round fully. */
export const radii = { sm: 8, md: 16, lg: 24, pill: 9999 };

/** "H S% L%" (as written in globals.css) to "#rrggbb". */
export function hslTripletToHex(triplet) {
  const parts = triplet.replace(/%/g, "").trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || !parts.every(Number.isFinite))
    throw new Error(`Not an "H S% L%" triplet: ${triplet}`);
  const [rawHue, s, l] = parts;
  const h = ((rawHue % 360) + 360) % 360;
  const sat = s / 100;
  const lig = l / 100;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return lig - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return (
    "#" +
    [f(0), f(8), f(4)]
      .map((v) =>
        Math.round(v * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** "#rrggbb" to the "H S% L%" triplet globals.css uses (one decimal). */
export function hexToHslTriplet(hex) {
  const { r, g, b } = hexToRgb(hex);
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  const r1 = (n) => Math.round(n * 10) / 10;
  return `${r1(h)} ${r1(s * 100)}% ${r1(l * 100)}%`;
}

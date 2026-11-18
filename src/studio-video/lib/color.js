/** Small color helpers (pure) for deriving a full palette from the four brand colors. */

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;

export function hexToRgb(hex, fallback = { r: 0, g: 0, b: 0 }) {
  const m = HEX.exec(String(hex ?? "").trim());
  if (!m) return fallback;
  let h = m[1];
  if (h.length === 3)
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function isHexColor(value) {
  return HEX.test(String(value ?? "").trim());
}

const clamp255 = (n) => Math.max(0, Math.min(255, Math.round(n)));

export function rgbToHex({ r, g, b }) {
  return `#${[r, g, b].map((v) => clamp255(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Hex color with alpha, as rgba(). */
export function alpha(hex, a) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, a))})`;
}

/** Linear mix: t = 0 -> a, t = 1 -> b. */
export function mix(a, b, t) {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex({
    r: x.r + (y.r - x.r) * t,
    g: x.g + (y.g - x.g) * t,
    b: x.b + (y.b - x.b) * t,
  });
}

/** WCAG relative luminance. */
export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The candidate with the best contrast on `bg` (first one that reaches `min`, else the best). */
export function readableOn(bg, candidates = ["#ffffff", "#111111"], min = 4.5) {
  let best = candidates[0];
  let bestRatio = 0;
  for (const c of candidates) {
    const ratio = contrastRatio(bg, c);
    if (ratio >= min) return c;
    if (ratio > bestRatio) {
      best = c;
      bestRatio = ratio;
    }
  }
  return best;
}

export function isDark(hex) {
  return luminance(hex) < 0.22;
}

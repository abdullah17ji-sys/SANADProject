// Straight from its source, so the student bar does not pull in the token tables.
import { contrastRatio } from "@/studio-video/lib/color";

// What the student bar puts on its background: white for the brand, on-green
// (#dbf0e6, the --on-green token) for nav labels, and the gold active pill (--warm).
export const ON_GREEN = "#dbf0e6";
export const GOLD = "#ec9027";
const MIN_TEXT_CONTRAST = 4.5;
const MIN_SHAPE_CONTRAST = 3;

/**
 * The academy's brand colour for its student bar, as "#rrggbb", or null to use
 * SANAD green. A colour is kept only when white and on-green text both reach
 * 4.5:1 on it and the gold active pill reaches 3:1 against it.
 */
export function portalBarColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(typeof hex === "string" ? hex : "");
  if (!m) return null;
  const color = `#${m[1].toLowerCase()}`;
  return contrastRatio(color, "#ffffff") >= MIN_TEXT_CONTRAST &&
    contrastRatio(color, ON_GREEN) >= MIN_TEXT_CONTRAST &&
    contrastRatio(color, GOLD) >= MIN_SHAPE_CONTRAST
    ? color
    : null;
}

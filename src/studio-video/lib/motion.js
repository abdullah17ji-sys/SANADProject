/**
 * Motion presets (pure): CSS for the storyboard's motion.enter / motion.emphasis directions, given
 * an animation progress p in [0, 1]. Direction-aware: "start" is left in LTR and right in RTL.
 */

export const ENTER_TYPES = [
  "fade",
  "slide-up",
  "slide-side",
  "scale",
  "typewriter",
  "draw",
];
export const EMPHASIS_TYPES = ["none", "pulse", "highlight", "zoom"];

const clamp01 = (p) => Math.max(0, Math.min(1, Number.isFinite(p) ? p : 1));

/**
 * Style for an element entering with `kind` at progress `p` (springs may overshoot past 1; we
 * keep the overshoot for transforms and clamp opacity).
 */
export function enterStyle(kind, p, { rtl = false, distance = 56 } = {}) {
  const opacity = clamp01(p);
  const inv = 1 - p;
  const sideSign = rtl ? 1 : -1; // comes from the start side
  switch (kind) {
    case "slide-up":
      return { opacity, transform: `translate3d(0, ${inv * distance}px, 0)` };
    case "slide-side":
      return {
        opacity,
        transform: `translate3d(${sideSign * inv * distance * 1.6}px, 0, 0)`,
      };
    case "scale":
      return { opacity, transform: `scale(${0.82 + 0.18 * p})` };
    case "draw": {
      const hidden = `${(1 - opacity) * 100}%`;
      return {
        opacity: Math.min(1, opacity * 3),
        clipPath: rtl
          ? `inset(-20% 0 -20% ${hidden})`
          : `inset(-20% ${hidden} -20% 0)`,
      };
    }
    case "typewriter":
      // Text itself is revealed by <Typewriter>; containers just fade.
      return { opacity };
    case "fade":
    default:
      return { opacity, transform: `translate3d(0, ${inv * 14}px, 0)` };
  }
}

/** Scene-wide scale for emphasis "zoom" (slow push-in over the scene). */
export function zoomScale(frame, durationInFrames, amount = 0.06) {
  if (!(durationInFrames > 0)) return 1;
  return 1 + amount * clamp01(frame / durationInFrames);
}

/** Gentle breathing scale for emphasis "pulse", starting at `startFrame`. */
export function pulseScale(frame, fps, startFrame = 0, amount = 0.035) {
  if (frame < startFrame) return 1;
  const t = (frame - startFrame) / fps;
  return 1 + amount * (0.5 - 0.5 * Math.cos(t * Math.PI * 1.1));
}

/** How much of a text is visible for a typewriter at progress p (by grapheme or by word). */
export function typewriterSlice(text, p, { byWord = false } = {}) {
  const value = String(text ?? "");
  const progress = clamp01(p);
  if (byWord) {
    const parts = value.split(/(\s+)/u);
    const wordCount = parts.filter((x) => x.trim()).length;
    let keep = Math.round(wordCount * progress);
    let out = "";
    for (const part of parts) {
      if (part.trim()) {
        if (keep <= 0) break;
        keep -= 1;
      }
      out += part;
    }
    return out.trimEnd();
  }
  const chars = Array.from(value);
  return chars.slice(0, Math.round(chars.length * progress)).join("");
}

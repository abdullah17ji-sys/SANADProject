/**
 * Deterministic text fitting (pure). We cannot measure DOM text during rendering without layout
 * thrash, so we estimate glyph widths in em units per script and pick the largest font size that
 * keeps a text inside a box. Scenes also apply CSS line clamping as a last safety net.
 */

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/u;
const CJK = /[぀-ヿ㐀-鿿가-힯]/u;
const NARROW = /[ilj.,:;'!|()[\]{}`"tfr1]/;
const WIDE = /[mwMW@%&]/;
const UPPER = /[A-Z]/;
const DIGIT = /[0-9]/;

/** Approximate advance width of one character in em. */
export function charWidthEm(ch) {
  if (ch === " ") return 0.28;
  if (ch === "ـ") return 0.3; // tatweel
  if (/[ً-ٰٟ]/u.test(ch)) return 0; // Arabic harakat do not advance
  if (ARABIC.test(ch)) return 0.52;
  if (CJK.test(ch)) return 1;
  if (WIDE.test(ch)) return 0.86;
  if (NARROW.test(ch)) return 0.3;
  if (UPPER.test(ch)) return 0.66;
  if (DIGIT.test(ch)) return 0.58;
  return 0.54;
}

/** Estimated width of `text` in em (multiply by font size for px). */
export function measureTextEm(text, { weightFactor = 1 } = {}) {
  let em = 0;
  for (const ch of String(text ?? "")) em += charWidthEm(ch);
  return em * weightFactor;
}

/** Greedy word wrap: number of lines `text` takes at `fontSize` inside `maxWidth` px. */
export function countLines(
  text,
  fontSize,
  maxWidth,
  { weightFactor = 1 } = {},
) {
  const value = String(text ?? "").trim();
  if (!value) return 0;
  const space = charWidthEm(" ") * fontSize * weightFactor;
  let lines = 0;
  for (const paragraph of value.split(/\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines += 1;
      continue;
    }
    lines += 1;
    let lineWidth = 0;
    for (const word of words) {
      const w = measureTextEm(word, { weightFactor }) * fontSize;
      if (w > maxWidth) {
        // A word longer than the box breaks across lines.
        if (lineWidth > 0) lines += 1;
        const extra = Math.ceil(w / maxWidth) - 1;
        lines += extra;
        lineWidth = w - extra * maxWidth;
        continue;
      }
      const next = lineWidth === 0 ? w : lineWidth + space + w;
      if (next > maxWidth) {
        lines += 1;
        lineWidth = w;
      } else {
        lineWidth = next;
      }
    }
  }
  return lines;
}

export const FIT_SLACK = 0.93;

/**
 * Largest font size in [minSize, maxSize] such that the text fits in `maxLines` lines and in
 * `maxHeight` px (if given). Returns minSize when nothing fits (callers then clamp lines).
 */
export function fitFontSize(
  text,
  {
    maxWidth,
    maxHeight = Infinity,
    maxLines = Infinity,
    maxSize = 96,
    minSize = 20,
    lineHeight = 1.2,
    step = 2,
    weightFactor = 1,
  },
) {
  const value = String(text ?? "").trim();
  if (!value || !(maxWidth > 0)) return maxSize;
  // Keep a little slack: estimates are averages and browsers wrap a bit earlier than our model.
  const width = maxWidth * FIT_SLACK;
  for (let size = maxSize; size >= minSize; size -= step) {
    const lines = countLines(value, size, width, { weightFactor });
    if (lines <= maxLines && lines * size * lineHeight <= maxHeight)
      return size;
  }
  return minSize;
}

/** Shorten to at most `maxChars` characters, cutting at a word boundary and adding an ellipsis. */
export function truncateText(text, maxChars) {
  const value = String(text ?? "").trim();
  if (!(maxChars > 0) || value.length <= maxChars) return value;
  const cut = value.slice(0, Math.max(1, maxChars - 1));
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s,.;:،؛-]+$/u, "")}…`;
}

/** True when the string contains Arabic script. */
export function hasArabic(text) {
  return ARABIC.test(String(text ?? ""));
}

/** CSS that clamps a block to `lines` lines with an ellipsis. */
export function clampStyle(lines) {
  return {
    display: "-webkit-box",
    WebkitLineClamp: lines,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
    overflowWrap: "anywhere",
  };
}

/**
 * Height (px) a fitted text block will take: lines x size x line-height. Lets scenes place content
 * right under a heading whatever its length.
 */
export function fittedBlockHeight(text, opts) {
  const value = String(text ?? "").trim();
  if (!value) return 0;
  const size = fitFontSize(value, opts);
  const lines = Math.min(
    opts.maxLines ?? Infinity,
    Math.max(1, countLines(value, size, opts.maxWidth * FIT_SLACK, opts)),
  );
  return Math.ceil(lines * size * (opts.lineHeight ?? 1.2));
}

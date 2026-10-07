/**
 * Removes running headers, footers and page numbers so they don't pollute every chunk.
 *
 * A line is a header/footer when (digits ignored) it appears within the first or last
 * EDGE_LINES lines of at least half the pages (and of 3 pages or more).
 */

const EDGE_LINES = 2;
const MIN_PAGES = 3;

// "4", "- 4 -", "(4)", "Page 4", "Page 4 of 96", "4 / 96", "صفحة 4", "٤ من ٩٦"
const PAGE_NUMBER =
  /^[\s\-–—(\[|]*(?:(?:page|p\.|صفحة|ص)\s*)?[0-9٠-٩]+(?:\s*(?:\/|of|من)\s*[0-9٠-٩]+)?[\s\-–—)\]|]*$/i;

// Captions are content even when they repeat at page edges ("Figure 3", "جدول 2").
const CAPTION = /^(figure|fig\.|table|شكل|جدول|صورة)\s/i;

const key = (text) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[0-9٠-٩]+/g, "#")
    .replace(/\s+/g, " ");

const isEdge = (index, length) =>
  index < EDGE_LINES || index >= length - EDGE_LINES;

/**
 * @template T
 * @param {T[][]} pages lines per page
 * @param {(line: T) => string} [getText]
 * @returns {T[][]}
 */
export function stripRepeatedLines(
  pages,
  getText = (line) => /** @type {any} */ (line),
) {
  const repeated = new Set();
  if (pages.length >= MIN_PAGES) {
    const counts = new Map();
    for (const lines of pages) {
      const seen = new Set(
        lines
          .filter((_, i) => isEdge(i, lines.length))
          .map((l) => key(getText(l))),
      );
      for (const k of seen) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const threshold = Math.max(MIN_PAGES, Math.ceil(pages.length / 2));
    for (const [k, n] of counts)
      if (k && n >= threshold && !CAPTION.test(k)) repeated.add(k);
  }

  return pages.map((lines) => {
    let kept = lines.filter(
      (l, i) => !(isEdge(i, lines.length) && repeated.has(key(getText(l)))),
    );
    // One page number per edge at most: more numeric lines are table cells or equations.
    if (kept.length && PAGE_NUMBER.test(getText(kept[0]))) kept = kept.slice(1);
    if (kept.length && PAGE_NUMBER.test(getText(kept.at(-1))))
      kept = kept.slice(0, -1);
    return kept;
  });
}

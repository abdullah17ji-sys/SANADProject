/**
 * Rebuilds text lines from pdf.js text items.
 *
 * pdf.js returns one item per text run; many PDFs (all Arabic Word exports we tried) place
 * each word separately without a space glyph, so joining items blindly glues words
 * together ("التربيةالخاصة"). A space is inserted when two runs on the same baseline are
 * separated by a visible gap. Works for RTL and LTR runs: the gap is measured on whichever
 * side the runs face each other.
 *
 * @typedef {{ text: string, size: number }} Line   size = largest font size on the line
 */

// Word gaps in real PDFs are ~0.15-0.25 em; letter-level splits are ~0.
const SPACE_GAP_EM = 0.1;
// Runs whose baselines differ by more than this (in em) are on different lines.
const SAME_LINE_EM = 0.5;

/** @param {any[]} items pdf.js TextItem[] @returns {Line[]} */
export function assembleLines(items) {
  /** @type {Line[]} */
  const lines = [];
  let cur = null;
  let breakNext = false;

  const flush = () => {
    const text = cur?.text.replace(/\s+/g, " ").trim();
    if (text) lines.push({ text, size: Math.round(cur.size * 10) / 10 });
    cur = null;
  };

  for (const it of items) {
    const str = it.str ?? "";
    const x = it.transform[4];
    const y = it.transform[5];
    const size = Math.abs(it.height || it.transform[3] || 0);
    const blank = str.trim() === "";

    if (str !== "") {
      const sameLine =
        cur &&
        !breakNext &&
        (blank ||
          Math.abs(y - cur.y) <= Math.max(size, cur.size) * SAME_LINE_EM);
      if (!sameLine) {
        flush();
        cur = { text: "", size: 0, y, last: null };
      }
      breakNext = false;

      if (blank) {
        cur.text += " ";
      } else {
        if (cur.last && !/\s$/.test(cur.text)) {
          const gap = Math.min(
            Math.abs(x - (cur.last.x + cur.last.w)), // LTR: previous run ends where this starts
            Math.abs(cur.last.x - (x + it.width)), // RTL: this run ends where the previous starts
          );
          if (gap > Math.max(size, cur.size) * SPACE_GAP_EM) cur.text += " ";
        }
        cur.text += str;
        cur.size = Math.max(cur.size, size);
        cur.y = y;
        cur.last = { x, w: it.width };
      }
    }
    if (it.hasEOL) breakNext = true;
  }
  flush();
  return lines;
}

/**
 * Text-layer quality gate. A scanned PDF has no text (or OCR-less garbage); when most of
 * its pages fail, the material is marked needs_ocr instead of being embedded.
 * TODO(phase3-ocr): run OCR for needs_ocr materials once the user approves the cost.
 */

const MIN_CHARS = 30;
const MIN_LETTER_RATIO = 0.5;
const MAX_BAD_PAGE_RATIO = 0.6;

/** @param {string} text */
export function pageQuality(text) {
  const visible = String(text ?? "").replace(/\s/g, "");
  const chars = visible.length;
  const letters = (visible.match(/\p{L}/gu) || []).length;
  const letterRatio = chars ? letters / chars : 0;
  return {
    ok: chars >= MIN_CHARS && letterRatio >= MIN_LETTER_RATIO,
    chars,
    letterRatio,
  };
}

/** @param {string[]} pageTexts */
export function needsOcr(pageTexts) {
  if (!pageTexts.length) return true;
  const bad = pageTexts.filter((t) => !pageQuality(t).ok).length;
  return bad / pageTexts.length > MAX_BAD_PAGE_RATIO;
}

/**
 * Repairs for Arabic text damaged by PDF font mappings. Each repair runs only when the
 * whole document shows that damage's signature, so clean documents are never touched.
 */

// Arabic letters except ة (U+0629).
const LETTER_NOT_TEH_MARBUTA = "[ء-بت-ي]";

// Lam ligatures extracted in reversed order: "الإ" -> "اإل", "الم" -> "امل".
// "اإل" / "األ" / "اآل" never occur in correct Arabic, so they identify the damage.
const REVERSED_LIGATURE_SIGNATURE = /ا[إأآ]ل/g;
// Tatweel (kashida) mapped to ة: "صةةةعوبةات". "ةة" never occurs in correct Arabic.
const TATWEEL_AS_TEH_SIGNATURE = /ةة/g;
const MIN_SIGNATURE_HITS = 2;

const count = (text, re) => (text.match(re) || []).length;

/** @param {string} text a whole document (lines joined with "\n") @returns {string} */
export function repairArabicGlyphs(text) {
  let out = text;
  if (count(out, TATWEEL_AS_TEH_SIGNATURE) >= MIN_SIGNATURE_HITS) {
    out = out
      // ة can only end a word: one followed by a letter is a stretched glyph.
      .replace(new RegExp(`ة+(?=${LETTER_NOT_TEH_MARBUTA})`, "g"), "")
      .replace(/ة{2,}/g, "ة");
  }
  if (count(out, REVERSED_LIGATURE_SIGNATURE) >= MIN_SIGNATURE_HITS) {
    out = out
      .replace(/ا([إأآ])ل/g, "ال$1")
      // "امل" / "اال" only at the start of a word (optionally after the و prefix), so
      // real words such as "كامل" or "شامل" are left alone.
      .replace(/(^|[^\p{L}\p{M}])(و?)ا([ما])ل/gu, "$1$2ال$3");
  }
  return out;
}

const ARABIC_WORD = /^[؀-ۿ]+$/;

/**
 * True when Arabic words look stored in visual (reversed) order: the article "ال" shows
 * up at the END of words ("ةيبرتلا") instead of the start.
 * @param {string} text
 */
export function isReversedArabic(text) {
  let forward = 0;
  let reversed = 0;
  for (const word of text.split(/\s+/)) {
    if (!ARABIC_WORD.test(word) || word.length < 3) continue;
    if (word.startsWith("ال")) forward++;
    if (word.endsWith("لا") || word.startsWith("ة")) reversed++;
  }
  return reversed >= 3 && reversed > 2 * forward;
}

/**
 * Reverses the letters of each Arabic word. Word order inside a line is kept as is —
 * good enough for search and embeddings, which care about the words themselves.
 * @param {string} text
 */
export function reverseArabicWords(text) {
  return text.replace(/[؀-ۿ]+/g, (word) => [...word].reverse().join(""));
}

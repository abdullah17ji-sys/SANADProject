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
// A signature must be frequent, not just present: a few typos in a long clean book must
// not trigger a document-wide rewrite.
const MIN_SIGNATURE_HITS = 3;
const MIN_HITS_PER_10K_LETTERS = 5;

const count = (text, re) => (text.match(re) || []).length;
const ARABIC_LETTERS = /[ء-ي]/g;

function hasSignature(text, re) {
  const hits = count(text, re);
  return (
    hits >= MIN_SIGNATURE_HITS &&
    hits * 10_000 >= MIN_HITS_PER_10K_LETTERS * count(text, ARABIC_LETTERS)
  );
}

/** @param {string} text a whole document (lines joined with "\n") @returns {string} */
export function repairArabicGlyphs(text) {
  let out = text;
  if (hasSignature(out, TATWEEL_AS_TEH_SIGNATURE)) {
    out = out
      // ة can only end a word: one followed by a letter is a stretched glyph.
      .replace(new RegExp(`ة+(?=${LETTER_NOT_TEH_MARBUTA})`, "g"), "")
      .replace(/ة{2,}/g, "ة");
  }
  if (hasSignature(out, REVERSED_LIGATURE_SIGNATURE)) {
    out = out
      .replace(/ا([إأآ])ل/g, "ال$1")
      // "امل" / "اال" only at the start of a word (optionally after the و prefix), so
      // real words such as "كامل" or "شامل" are left alone.
      .replace(/(^|[^\p{L}\p{M}])(و?)ا([ما])ل/gu, "$1$2ال$3");
  }
  return out;
}

// Arabic letters and harakat only: digits (U+0660-0669) and punctuation (، ؛ ؟) are not
// part of a word and must not be reversed.
const ARABIC_RUN = /[ء-ٰٟ-ۓ]+/g;
const MIN_ARABIC_WORDS = 20;
// ة and ى can only END a word; a word starting with one is a reversed word.
const IMPOSSIBLE_START = /^[ةى]/;

/**
 * True when Arabic words look stored in visual (reversed) order. Strong evidence only:
 * words starting with ة / ى (impossible in correct Arabic), backed by many words ending
 * in a reversed article "لا" — which alone also matches real words (أولا, مثلا, إلا).
 * @param {string} text
 */
export function isReversedArabic(text) {
  let words = 0;
  let forward = 0;
  let reversedArticle = 0;
  let impossible = 0;
  for (const word of text.match(ARABIC_RUN) ?? []) {
    if (word.length < 3) continue;
    words++;
    if (word.startsWith("ال")) forward++;
    if (word.endsWith("لا")) reversedArticle++;
    if (IMPOSSIBLE_START.test(word)) impossible++;
  }
  return (
    words >= MIN_ARABIC_WORDS &&
    impossible >= 3 &&
    reversedArticle + impossible > 4 * forward
  );
}

/**
 * Reverses the letters of each Arabic word. Word order inside a line is kept as is —
 * good enough for search and embeddings, which care about the words themselves.
 * @param {string} text
 */
export function reverseArabicWords(text) {
  return text.replace(ARABIC_RUN, (word) => [...word].reverse().join(""));
}

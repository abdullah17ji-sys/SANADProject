/**
 * Arabic / English text normalization for the RAG pipeline (FR72).
 *
 * Two outputs, two jobs:
 *   - cleanText()     -> `content`: faithful text shown to students and given to the LLM.
 *   - toSearchText()  -> `search_text`: aggressively folded text for keyword search.
 *
 * toSearchText() is the ONLY normalizer for both stored chunks and search queries
 * (toQueryText() calls it), so a query and the passage that answers it always fold the
 * same way. Changing it requires `npm run rag:reindex` so stored rows match again.
 *
 * Pure functions, no I/O.
 */

// Zero-width and bidi control characters that PDF extractors leave behind.
const INVISIBLES = /[​-‏‪-‮⁦-⁩﻿­]/g;
const TATWEEL = /ـ/g;
// Harakat (U+064B-U+0652), Quranic marks (U+0653-U+065F) and superscript alef (U+0670).
const DIACRITICS = /[ً-ٰٟ]/g;
const ARABIC_LETTER = /[ء-يٱ-ۓ]/;
const LATIN_LETTER = /[A-Za-z]/;

const LETTER_FOLDS = {
  أ: "ا", // أ -> ا
  إ: "ا", // إ -> ا
  آ: "ا", // آ -> ا
  ٱ: "ا", // ٱ -> ا
  ى: "ي", // ى -> ي
  ة: "ه", // ة -> ه
  ؤ: "و", // ؤ -> و
  ئ: "ي", // ئ -> ي
  ی: "ي", // Persian ی -> ي
  ک: "ك", // Persian ک -> ك
};
const LETTER_FOLD_RE = new RegExp(
  `[${Object.keys(LETTER_FOLDS).join("")}]`,
  "g",
);

// Arabic-Indic (U+0660-0669) and Extended/Persian (U+06F0-06F9) digits -> ASCII.
const ARABIC_DIGITS = /[٠-٩۰-۹]/g;
function toAsciiDigit(ch) {
  const code = ch.charCodeAt(0);
  return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
}

// Definite-article / preposition prefixes, longest first. Postgres' `simple` config does no
// stemming, so without this "الخلية" never matches "خلية". Applied identically to chunks and
// queries; only stripped when at least 3 letters remain.
const ARABIC_PREFIXES = ["وال", "بال", "كال", "فال", "لل", "ال"];

/**
 * Faithful cleanup for display and LLM context: Unicode NFKC (folds Arabic presentation
 * forms U+FB50-U+FDFF / U+FE70-U+FEFF to base letters), drops tatweel and invisible
 * characters, normalizes whitespace. Keeps diacritics, case and punctuation.
 * @param {string} text
 * @returns {string}
 */
export function cleanText(text) {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(INVISIBLES, "")
    .replace(TATWEEL, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** @param {string} token */
function lightStemArabic(token) {
  if (!ARABIC_LETTER.test(token)) return token;
  for (const prefix of ARABIC_PREFIXES) {
    if (token.startsWith(prefix) && token.length - prefix.length >= 3)
      return token.slice(prefix.length);
  }
  return token;
}

/**
 * Folded text for keyword search: cleanText + lower-case, no diacritics, unified
 * alef/yeh/teh-marbuta/hamza forms, ASCII digits, light Arabic prefix stripping,
 * punctuation turned into spaces.
 * @param {string} text
 * @returns {string}
 */
export function toSearchText(text) {
  return cleanText(text)
    .toLowerCase()
    .replace(DIACRITICS, "")
    .replace(LETTER_FOLD_RE, (ch) => LETTER_FOLDS[ch])
    .replace(ARABIC_DIGITS, toAsciiDigit)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map(lightStemArabic)
    .join(" ");
}

// Question words and fillers, written in their toSearchText() form.
const STOPWORDS = new Set([
  // English
  "a",
  "an",
  "the",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "do",
  "does",
  "did",
  "what",
  "whats",
  "how",
  "why",
  "when",
  "where",
  "which",
  "who",
  "whom",
  "of",
  "in",
  "on",
  "at",
  "for",
  "to",
  "from",
  "by",
  "with",
  "and",
  "or",
  "about",
  "as",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "me",
  "please",
  "tell",
  "explain",
  "can",
  "could",
  "you",
  "i",
  "my",
  "there",
  "into",
  "than",
  // Arabic (folded + prefix-stripped)
  "في",
  "من",
  "على",
  "الى",
  "الي",
  "عن",
  "ما",
  "ماذا",
  "هل",
  "هو",
  "هي",
  "هذا",
  "هذه",
  "ذلك",
  "تلك",
  "التي",
  "الذي",
  "تي",
  "ذي",
  "كيف",
  "لماذا",
  "متى",
  "اين",
  "او",
  "و",
  "ثم",
  "ان",
  "كان",
  "مع",
  "كل",
  "بين",
  "عند",
  "لا",
  "لم",
  "لن",
  "قد",
  "اذا",
  "اشرح",
  "وضح",
  "عرف",
  "ممكن",
  "لو",
  "سمحت",
]);

/**
 * Normalizes a student's question for match_course_chunks: toSearchText() minus question
 * words / fillers. Falls back to the unfiltered form when everything is a stopword.
 * @param {string} query
 * @returns {string}
 */
export function toQueryText(query) {
  const folded = toSearchText(query);
  const kept = folded.split(" ").filter((t) => t && !STOPWORDS.has(t));
  return kept.length ? kept.join(" ") : folded;
}

/**
 * Dominant script of a text: "ar", "en", or "mixed" when the minority script is >= 20%.
 * @param {string} text
 * @returns {"ar" | "en" | "mixed"}
 */
export function detectLanguage(text) {
  let ar = 0;
  let en = 0;
  for (const ch of String(text ?? "")) {
    if (ARABIC_LETTER.test(ch)) ar++;
    else if (LATIN_LETTER.test(ch)) en++;
  }
  const total = ar + en;
  if (!total) return "en";
  const minority = Math.min(ar, en) / total;
  if (minority >= 0.2) return "mixed";
  return ar > en ? "ar" : "en";
}

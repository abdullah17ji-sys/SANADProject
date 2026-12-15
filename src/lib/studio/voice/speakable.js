/**
 * Pure "text for the ear" pre-processor applied to storyboard narration right before it is sent
 * to ElevenLabs. Safe anywhere (no server code).
 *
 * It is deliberately conservative: it only removes things a listener should never hear
 * (Markdown, backticks, emojis, raw URLs) and spells out a few symbols the voice tends to skip
 * or mispronounce in Arabic. It never translates, reorders or rewrites words. English technical
 * terms stay in Latin script.
 *
 * Captions come from the alignment ElevenLabs returns for the text we SEND, so the karaoke
 * captions show exactly what this function produced (e.g. "يساوي" instead of "=").
 *
 * The output is deterministic and idempotent (speakableText(speakableText(x)) === speakableText(x)),
 * because the narration hash (voice/plan.js) is computed over it.
 */

import { audioTagPattern, stripAudioTags } from "../../elevenlabs/audio-tags.js";

const ARABIC_LETTER = "\\u0621-\\u064A\\u066E-\\u06D3\\u06FA-\\u06FF";
const ARABIC_MARK = "\\u064B-\\u065F\\u0670";
const TATWEEL = "\\u0640";

// Emoji sequences: pictographs with optional variation selector / skin tone / ZWJ chains,
// keycaps ("1️⃣") and regional-indicator flags.
const EMOJI =
  /(?:\p{Extended_Pictographic}[\u{FE0E}\u{FE0F}\u{1F3FB}-\u{1F3FF}]*(?:‍\p{Extended_Pictographic}[\u{FE0E}\u{FE0F}\u{1F3FB}-\u{1F3FF}]*)*)|[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\u{FE0F}?⃣/gu;

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'«»()]+/giu;

/** URL -> its host name ("https://www.nodejs.org/en/download" -> "nodejs.org"). */
function spokenUrl(url) {
  const host = url
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .split(/[/?#:]/)[0]
    .replace(/[.,;:!?،؛؟]+$/u, "");
  return host || "";
}

/** Removes Markdown/HTML markup, keeping the readable text. */
function stripMarkup(text) {
  let t = text;
  // Fenced code: drop the fences (and the language tag), keep the content.
  t = t.replace(/```[^\n`]*\n?/g, " ");
  t = t.replace(/~~~[^\n~]*\n?/g, " ");
  // Images and links: keep the visible text.
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  // Inline code / stray backticks.
  t = t.replace(/`+/g, "");
  // HTML: line breaks become spaces, other tags keep their name ("<div>" -> "div").
  t = t.replace(/<br\s*\/?>/gi, " ");
  t = t.replace(/<\/?([A-Za-z][\w-]*)(?:\s[^<>]*)?\/?>/g, " $1 ");
  // Line-start markup: headings, block quotes, bullets, numbered-list markers, table rules.
  t = t.replace(/^[ \t]*#{1,6}[ \t]+/gm, "");
  t = t.replace(/^[ \t]*>+[ \t]?/gm, "");
  t = t.replace(/^[ \t]*[-*+•▪◦●–][ \t]+/gm, "");
  t = t.replace(/^[ \t]*\d{1,3}[.)][ \t]+/gm, "");
  t = t.replace(/^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*$/gm, "");
  t = t.replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, "");
  // Emphasis markers (only when they wrap text, so snake_case and "a * b" survive).
  t = t.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2");
  t = t.replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g, "$1$2");
  t = t.replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/gu, "$1$2");
  t = t.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "$1");
  // Table pipes between cells read as a short pause.
  t = t.replace(/[ \t]+\|[ \t]+/g, "، ");
  return t;
}

/** Symbols -> words, Arabic narration. */
function arabicSymbols(text) {
  let t = text;
  // Arrows ("A → B", "A -> B", "A => B").
  t = t.replace(/\s*(?:→|⟶|⇒|➜|➝|➡️?|-{1,2}>|=>)\s*/gu, " ثم ");
  // Percentages: "50%", "50 %", "%50", "٪50".
  t = t.replace(/(\d+(?:[.,٫]\d+)?)\s?[%٪]/gu, "$1 بالمئة");
  t = t.replace(/[%٪]\s?(\d+(?:[.,٫]\d+)?)/gu, "$1 بالمئة");
  // Spaced "=" and "&" only (leave "==", "a=b", "R&D" untouched).
  t = t.replace(/(^|\s)=(?=\s)/g, "$1يساوي");
  t = t.replace(/(^|\s)&{1,2}(?=\s)/g, "$1و");
  // Paths: " /api/users/:id" -> " المسار api slash users slash id" (not "CI/CD", "TCP/IP").
  t = t.replace(
    /(^|[\s(«"'“])\/([A-Za-z0-9_.{}:-]+(?:\/[A-Za-z0-9_.{}:-]+)*\/?)(?=$|[\s)»"'”,،;؛!?؟])/gu,
    (match, lead, path, offset, whole) => {
      const segments = path
        .split("/")
        .map((s) => s.replace(/^[:{]+|[}]+$/g, ""))
        .filter(Boolean);
      if (!segments.length) return match;
      // Don't say "المسار" twice when the sentence already introduces the path.
      const said = /(?:المسار|مسار|الرابط|route|path)\s*$/iu.test(whole.slice(0, offset + lead.length));
      return `${lead}${said ? "" : "المسار "}${segments.join(" slash ")}`;
    },
  );
  // Arabic letters glued to Latin letters/digits ("وExpress", "بـExpress", "الإصدار18").
  t = t.replace(
    new RegExp(`([${ARABIC_LETTER}][${ARABIC_MARK}]*)${TATWEEL}*(?=[A-Za-z0-9])`, "gu"),
    "$1 ",
  );
  t = t.replace(new RegExp(`([A-Za-z0-9])(?=[${ARABIC_LETTER}])`, "gu"), "$1 ");
  return t;
}

/** Symbols -> words, English narration. */
function englishSymbols(text) {
  let t = text;
  t = t.replace(/\s*(?:→|⟶|⇒|➜|➝|➡️?|-{1,2}>|=>)\s*/gu, " then ");
  t = t.replace(/(^|\s)=(?=\s)/g, "$1equals");
  t = t.replace(/(^|\s)&{1,2}(?=\s)/g, "$1and");
  return t;
}

const SENTENCE_END = /[.!?؟…]["'”»)\]]*$/u;
const CLAUSE_END = /[,،;؛:]+$/u;

/** Ends a line/paragraph with a full stop when it has none (a clause mark becomes a stop). */
function endSentence(line) {
  const s = line.trim();
  if (!s) return "";
  // A line that ends in an audio tag is left alone: "[pause]." would be noise.
  if (/\]$/.test(s) && audioTagPattern().test(s.slice(s.lastIndexOf("[")))) return s;
  if (SENTENCE_END.test(s)) return s;
  if (!/[\p{L}\p{N}]/u.test(s)) return s;
  return `${s.replace(CLAUSE_END, "")}.`;
}

/**
 * Narration -> the text actually spoken.
 * @param {string} text
 * @param {"ar" | "en" | string} [language]
 * @param {{ audioTags?: boolean }} [options] audioTags: the voice model understands [tags]
 *   (Eleven v3/v4); otherwise they are removed so they are never read aloud.
 * @returns {string}
 */
export function speakableText(text, language = "ar", { audioTags = false } = {}) {
  let t = String(text ?? "");
  if (!t.trim()) return "";
  if (!audioTags) t = stripAudioTags(t);
  else t = t.replace(audioTagPattern(), (tag) => ` ${tag} `);
  if (!t.trim()) return "";

  t = t.normalize("NFC").replace(/\r\n?/g, "\n");
  // Unicode spaces (NBSP, thin spaces...) -> plain spaces; drop BOM / bidi controls.
  t = t.replace(/[   -   　]/g, " ");
  t = t.replace(/[﻿‎‏‪-‮⁦-⁩]/g, "");

  t = t.replace(URL_RE, (url) => {
    const tail = url.match(/[.,;:!?،؛؟)\]]+$/u)?.[0] ?? "";
    return spokenUrl(url.slice(0, url.length - tail.length)) + tail;
  });
  t = stripMarkup(t);
  t = t.replace(EMOJI, " ");
  t = t.replace(/[︎️]/g, "");

  t = language === "ar" ? arabicSymbols(t) : englishSymbols(t);

  // Runs of the same punctuation ("!!!", "؟؟") -> one; keep "..." / "…".
  t = t.replace(/([!?؟،,;؛])\1+/gu, "$1");

  // Paragraphs/lines become sentences, then collapse whitespace.
  t = t
    .split(/\n+/)
    .map((line) => endSentence(line.replace(/[ \t]+/g, " ")))
    .filter(Boolean)
    .join(" ");
  t = t.replace(/\s+/g, " ");
  // No space before punctuation; a space after it when a word follows directly.
  t = t.replace(/\s+([.,!?;:،؛؟…]+)(?=\s|$)/gu, "$1");
  t = t.replace(/([،؛؟])(?=[\p{L}\p{N}])/gu, "$1 ");
  t = t.replace(/\(\s*\)/g, "").replace(/\s+/g, " ").trim();

  return endSentence(t);
}

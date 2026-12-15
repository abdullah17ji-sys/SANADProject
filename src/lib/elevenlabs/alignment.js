/**
 * Pure helpers over the character alignment returned by ElevenLabs
 * POST /v1/text-to-speech/{voice_id}/with-timestamps:
 *
 *   { characters: string[], character_start_times_seconds: number[],
 *     character_end_times_seconds: number[] }
 *
 * No server code here, so captions can be computed anywhere (tests, worker, browser).
 */

import { isTagText } from "./audio-tags.js";

// Any Unicode whitespace (incl. NBSP, Arabic text often carries it) separates words. Zero-width
// joiners/non-joiners are part of a word in Arabic/Persian script, so they are NOT separators.
const SEPARATOR = /^[\s\p{Z}]+$/u;
// A token is a "real" word when it has at least one letter or digit (Arabic letters are \p{L}).
const WORDLIKE = /[\p{L}\p{N}]/u;

const ms = (seconds) => {
  const n = Number(seconds);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : 0;
};

/**
 * Character timings -> word timings ({ text, startMs, endMs }[]), the shape of
 * NarrationAlignmentSchema.words. Works for any script that separates words with spaces
 * (Arabic, English, ...). Stand-alone punctuation tokens ("—", "...", "؟") are glued onto the
 * previous word (or the next one at the very start) so captions never show an orphan dash.
 * @param {{ characters?: string[], character_start_times_seconds?: number[], character_end_times_seconds?: number[] } | null | undefined} alignment
 * @returns {{ text: string, startMs: number, endMs: number }[]}
 */
export function alignmentToWords(alignment) {
  const chars = Array.isArray(alignment?.characters) ? alignment.characters : [];
  const starts = Array.isArray(alignment?.character_start_times_seconds)
    ? alignment.character_start_times_seconds
    : [];
  const ends = Array.isArray(alignment?.character_end_times_seconds)
    ? alignment.character_end_times_seconds
    : [];
  const n = Math.min(chars.length, starts.length, ends.length);

  // Audio tags ("[warm]") are in the alignment because they are in the text we send, but they
  // are never spoken: leave them out so captions and word timings only hold real words.
  const hidden = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (chars[i] !== "[") continue;
    for (let j = i + 1; j < Math.min(n, i + 42); j++) {
      if (chars[j] === "[") break;
      if (chars[j] !== "]") continue;
      if (isTagText(chars.slice(i, j + 1).join(""))) hidden.fill(1, i, j + 1);
      break;
    }
  }

  /** @type {{ text: string, startMs: number, endMs: number }[]} */
  const tokens = [];
  let current = null;
  for (let i = 0; i < n; i++) {
    if (hidden[i]) {
      if (current) tokens.push(current);
      current = null;
      continue;
    }
    const ch = typeof chars[i] === "string" ? chars[i] : "";
    if (ch === "" || SEPARATOR.test(ch)) {
      if (current) tokens.push(current);
      current = null;
      continue;
    }
    const start = ms(starts[i]);
    const end = Math.max(start, ms(ends[i]));
    if (!current) current = { text: ch, startMs: start, endMs: end };
    else {
      current.text += ch;
      current.endMs = Math.max(current.endMs, end);
    }
  }
  if (current) tokens.push(current);

  const words = [];
  let pending = null; // leading punctuation waiting for the first real word
  for (const token of tokens) {
    if (WORDLIKE.test(token.text)) {
      if (pending) {
        token.text = `${pending.text} ${token.text}`;
        token.startMs = Math.min(pending.startMs, token.startMs);
        pending = null;
      }
      words.push(token);
    } else if (words.length) {
      const prev = words[words.length - 1];
      prev.text = `${prev.text} ${token.text}`;
      prev.endMs = Math.max(prev.endMs, token.endMs);
    } else if (pending) {
      pending.text = `${pending.text} ${token.text}`;
      pending.endMs = Math.max(pending.endMs, token.endMs);
    } else {
      pending = { ...token };
    }
  }
  if (pending && !words.length) words.push(pending);

  // Monotonic: a word never starts before the previous one.
  for (let i = 1; i < words.length; i++) {
    if (words[i].startMs < words[i - 1].startMs) words[i].startMs = words[i - 1].startMs;
    if (words[i].endMs < words[i].startMs) words[i].endMs = words[i].startMs;
  }
  return words;
}

/**
 * Audio length in ms from the alignment(s): the latest character end time. Pass both the
 * original and the normalized alignment when available (normalization can lengthen speech,
 * e.g. "2026" -> "twenty twenty-six").
 * @param {...(object | null | undefined)} alignments
 */
export function audioDurationMs(...alignments) {
  let max = 0;
  for (const a of alignments) {
    const ends = Array.isArray(a?.character_end_times_seconds) ? a.character_end_times_seconds : [];
    for (const e of ends) {
      const v = ms(e);
      if (v > max) max = v;
    }
  }
  return max;
}

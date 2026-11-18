/**
 * Burned-in caption logic (pure). Words come from ElevenLabs alignment (ms relative to the start of
 * the scene's narration). They are grouped into short phrases (~6-10 words) that break on
 * punctuation and pauses, and at playback we show one phrase and highlight the active word.
 */

const SENTENCE_END = /[.!?؟…]["'”»)]*$/u;
const CLAUSE_END = /[,،;؛:]["'”»)]*$/u;

/** Clean, sorted word list with sane timings. */
export function normalizeWords(words) {
  if (!Array.isArray(words)) return [];
  return words
    .map((w) => ({
      text: String(w?.text ?? "").trim(),
      startMs: Math.max(0, Number(w?.startMs) || 0),
      endMs: Math.max(0, Number(w?.endMs) || 0),
    }))
    .filter((w) => w.text.length > 0)
    .map((w) => ({ ...w, endMs: Math.max(w.endMs, w.startMs) }))
    .sort((a, b) => a.startMs - b.startMs);
}

/**
 * Synthetic word timings for a text spoken over `durationMs` (silent previews / fixtures).
 * Longer words take longer; punctuation adds a short pause.
 */
export function synthesizeWordTimings(text, durationMs, { startMs = 0 } = {}) {
  const tokens = String(text ?? "")
    .split(/\s+/u)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0 || !(durationMs > 0)) return [];
  const weights = tokens.map((t) => {
    const pause = SENTENCE_END.test(t) ? 3 : CLAUSE_END.test(t) ? 1.5 : 0;
    return 2 + Math.min(t.length, 14) + pause;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const words = [];
  let cursor = startMs;
  tokens.forEach((token, i) => {
    const slot = (weights[i] / totalWeight) * durationMs;
    const pause = SENTENCE_END.test(token)
      ? 3
      : CLAUSE_END.test(token)
        ? 1.5
        : 0;
    const speak = slot * ((weights[i] - pause) / weights[i]);
    words.push({
      text: token,
      startMs: Math.round(cursor),
      endMs: Math.round(cursor + speak),
    });
    cursor += slot;
  });
  return words;
}

const phraseText = (words) => words.map((w) => w.text).join(" ");

/**
 * Group words into caption phrases.
 * @returns {{ words: {text,startMs,endMs}[], text: string, startMs: number, endMs: number }[]}
 */
export function groupCaptionPhrases(
  rawWords,
  { maxWords = 9, minWords = 3, maxChars = 58, pauseMs = 650 } = {},
) {
  const words = normalizeWords(rawWords);
  const groups = [];
  let current = [];
  let chars = 0;

  const flush = () => {
    if (current.length) groups.push(current);
    current = [];
    chars = 0;
  };

  words.forEach((word, i) => {
    const prev = current[current.length - 1];
    if (prev) {
      const gap = word.startMs - prev.endMs;
      const wouldBe = chars + 1 + word.text.length;
      if (
        current.length >= maxWords ||
        wouldBe > maxChars ||
        (gap >= pauseMs && current.length >= 2) ||
        (SENTENCE_END.test(prev.text) && current.length >= minWords) ||
        (CLAUSE_END.test(prev.text) && current.length >= 6)
      ) {
        flush();
      }
    }
    current.push(word);
    chars += (current.length > 1 ? 1 : 0) + word.text.length;
    if (i === words.length - 1) flush();
  });

  // Merge a dangling 1-2 word phrase into the previous one when it still fits comfortably.
  const merged = [];
  for (const group of groups) {
    const last = merged[merged.length - 1];
    if (
      last &&
      group.length <= 2 &&
      last.length + group.length <= maxWords + 2 &&
      phraseText(last).length + 1 + phraseText(group).length <= maxChars + 12 &&
      group[0].startMs - last[last.length - 1].endMs < pauseMs &&
      !SENTENCE_END.test(last[last.length - 1].text)
    ) {
      merged[merged.length - 1] = last.concat(group);
    } else {
      merged.push(group);
    }
  }

  return merged.map((group) => ({
    words: group,
    text: phraseText(group),
    startMs: group[0].startMs,
    endMs: group[group.length - 1].endMs,
  }));
}

/**
 * Which phrase/word is showing at `timeMs`.
 * A phrase stays on screen until the next one starts, or `holdMs` after its last word.
 * @returns {{ phraseIndex: number, wordIndex: number } | null}
 */
export function captionAt(
  phrases,
  timeMs,
  { holdMs = 700, leadMs = 120 } = {},
) {
  if (
    !Array.isArray(phrases) ||
    phrases.length === 0 ||
    !Number.isFinite(timeMs)
  )
    return null;
  for (let i = phrases.length - 1; i >= 0; i -= 1) {
    const phrase = phrases[i];
    if (timeMs < phrase.startMs - leadMs) continue;
    const next = phrases[i + 1];
    const until = next
      ? Math.min(next.startMs - leadMs, phrase.endMs + holdMs)
      : phrase.endMs + holdMs;
    if (timeMs > until) return null;
    let wordIndex = -1;
    phrase.words.forEach((w, j) => {
      if (w.startMs <= timeMs) wordIndex = j;
    });
    return { phraseIndex: i, wordIndex };
  }
  return null;
}

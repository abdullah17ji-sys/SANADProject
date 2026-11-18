import { describe, expect, it } from "vitest";
import {
  captionAt,
  groupCaptionPhrases,
  normalizeWords,
  synthesizeWordTimings,
} from "../src/studio-video/lib/captions.js";

const timed = (text, { gapAfter = {}, wordMs = 300 } = {}) => {
  let t = 0;
  return text.split(" ").map((w, i) => {
    const word = { text: w, startMs: t, endMs: t + wordMs };
    t += wordMs + 50 + (gapAfter[i] ?? 0);
    return word;
  });
};

describe("normalizeWords", () => {
  it("drops empty words, sorts and repairs timings", () => {
    const out = normalizeWords([
      { text: "b", startMs: 500, endMs: 400 },
      { text: " ", startMs: 0, endMs: 10 },
      { text: "a", startMs: 100, endMs: 300 },
    ]);
    expect(out).toEqual([
      { text: "a", startMs: 100, endMs: 300 },
      { text: "b", startMs: 500, endMs: 500 },
    ]);
    expect(normalizeWords(null)).toEqual([]);
  });
});

describe("synthesizeWordTimings", () => {
  it("spreads words monotonically over the duration", () => {
    const words = synthesizeWordTimings("One two three. Four, five six", 3000);
    expect(words.map((w) => w.text)).toEqual([
      "One",
      "two",
      "three.",
      "Four,",
      "five",
      "six",
    ]);
    for (let i = 1; i < words.length; i += 1)
      expect(words[i].startMs).toBeGreaterThanOrEqual(words[i - 1].endMs);
    expect(words[words.length - 1].endMs).toBeLessThanOrEqual(3000);
    expect(words[0].startMs).toBe(0);
  });

  it("works for Arabic and handles empty input", () => {
    expect(synthesizeWordTimings("مرحبا بكم في الدرس", 2000)).toHaveLength(4);
    expect(synthesizeWordTimings("", 2000)).toEqual([]);
    expect(synthesizeWordTimings("hi", 0)).toEqual([]);
  });
});

describe("groupCaptionPhrases", () => {
  it("keeps phrases within the word limit", () => {
    const words = timed("a b c d e f g h i j k l m n o p q r s t");
    const phrases = groupCaptionPhrases(words, { maxWords: 8 });
    expect(phrases.every((p) => p.words.length <= 10)).toBe(true);
    expect(
      phrases
        .flatMap((p) => p.words)
        .map((w) => w.text)
        .join(" "),
    ).toBe("a b c d e f g h i j k l m n o p q r s t");
  });

  it("breaks after sentence punctuation (Latin and Arabic)", () => {
    const en = groupCaptionPhrases(
      timed("This is the first sentence. And here is the second one"),
    );
    expect(en[0].text).toBe("This is the first sentence.");
    const ar = groupCaptionPhrases(
      timed("هذه هي الجملة الأولى؟ وهذه هي الجملة الثانية"),
    );
    expect(ar[0].text).toBe("هذه هي الجملة الأولى؟");
  });

  it("breaks on long pauses", () => {
    const words = timed("one two three four five six", {
      gapAfter: { 2: 900 },
    });
    const phrases = groupCaptionPhrases(words);
    expect(phrases.map((p) => p.text)).toEqual([
      "one two three",
      "four five six",
    ]);
  });

  it("respects the character budget", () => {
    const long = "internationalization ".repeat(6).trim();
    const phrases = groupCaptionPhrases(timed(long), { maxChars: 50 });
    expect(phrases.every((p) => p.text.length <= 50 + 12 + 21)).toBe(true);
    expect(phrases.length).toBeGreaterThan(1);
  });

  it("merges a dangling single word into the previous phrase", () => {
    const phrases = groupCaptionPhrases(timed("a b c d e f g h i"), {
      maxWords: 8,
    });
    expect(phrases).toHaveLength(1);
    expect(phrases[0].words).toHaveLength(9);
  });

  it("returns timing bounds per phrase", () => {
    const [p] = groupCaptionPhrases(timed("hello world"));
    expect(p.startMs).toBe(0);
    expect(p.endMs).toBe(650);
  });
});

describe("captionAt", () => {
  const phrases = groupCaptionPhrases(timed("one two three. four five six"));

  it("returns the active phrase and word", () => {
    expect(captionAt(phrases, 0)).toEqual({ phraseIndex: 0, wordIndex: 0 });
    expect(captionAt(phrases, 400)).toEqual({ phraseIndex: 0, wordIndex: 1 });
    expect(captionAt(phrases, phrases[1].startMs + 10)).toEqual({
      phraseIndex: 1,
      wordIndex: 0,
    });
  });

  it("shows a phrase slightly before its first word (no active word yet)", () => {
    expect(captionAt(phrases, -50)).toEqual({ phraseIndex: 0, wordIndex: -1 });
  });

  it("hides captions long after the last word and before speech", () => {
    expect(captionAt(phrases, -1000)).toBeNull();
    expect(captionAt(phrases, phrases[1].endMs + 5000)).toBeNull();
    expect(captionAt([], 100)).toBeNull();
    expect(captionAt(phrases, Number.NaN)).toBeNull();
  });
});

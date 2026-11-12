import { describe, it, expect } from "vitest";
import {
  chunkDocument,
  splitSentences,
  detectHeadings,
} from "@/lib/ai/rag/chunk";
import { countTokens } from "@/lib/ai/tokens";

const BODY = 12;
const line = (text, size = BODY) => ({ text, size });
const page = (n, lines) => ({
  page: n,
  lines,
  text: lines.map((l) => l.text).join("\n"),
});

const sentence = (i) =>
  `Sentence number ${i} explains how the mitochondria turn glucose into usable energy.`;

const opts = {
  courseTitle: "Biology 101",
  materialTitle: "Cells.pdf",
  maxTokens: 120,
  overlap: 0.15,
};

/** Rebuild a section's text the way getMaterialSections() does (retrieve.js buildSections). */
const rebuild = (chunks) =>
  chunks.map((c) => c.content.slice(c.overlapChars).trim()).join(" ");

describe("splitSentences", () => {
  it("splits on . ? ! and Arabic ؟ ؛ and newlines", () => {
    expect(splitSentences("One. Two? Three! أربعة؟ خمسة؛ ستة\nسبعة")).toEqual([
      "One.",
      "Two?",
      "Three!",
      "أربعة؟",
      "خمسة؛",
      "ستة",
      "سبعة",
    ]);
  });
  it("does not split after abbreviations and single-letter initials", () => {
    expect(
      splitSentences("See e.g. the table. Ask Dr. Ali and د. تركي now."),
    ).toEqual(["See e.g. the table.", "Ask Dr. Ali and د. تركي now."]);
  });
  it("keeps a list number with its item", () => {
    expect(
      splitSentences("1. First point here. 2. Second point here."),
    ).toEqual(["1. First point here.", "2. Second point here."]);
  });

  it("keeps decimals together", () => {
    expect(splitSentences("It is 3.5 percent. Done.")).toEqual([
      "It is 3.5 percent.",
      "Done.",
    ]);
  });
});

describe("detectHeadings", () => {
  it("treats short lines in a larger font as headings, ranked by size", () => {
    const pages = [
      page(1, [
        line("Chapter 1", 26),
        line("Cell structure", 20),
        ...Array.from({ length: 6 }, (_, i) => line(sentence(i))),
        line("Membranes", 16),
        line(sentence(9)),
      ]),
    ];
    const marked = detectHeadings(pages).flatMap((p) => p.lines);
    expect(
      marked.filter((l) => l.level != null).map((l) => [l.text, l.level]),
    ).toEqual([
      ["Chapter 1", 0],
      ["Cell structure", 1],
      ["Membranes", 2],
    ]);
  });

  it("does not treat large-font sentences or list items as headings", () => {
    const pages = [
      page(1, [
        ...Array.from({ length: 6 }, (_, i) => line(sentence(i))),
        line("مقدمة عامة.", 16),
        line("من هو الطفل ذو الإعاقة؟", 16),
        line(`${"A very long line in a bigger font ".repeat(6)}`, 16),
      ]),
    ];
    expect(detectHeadings(pages)[0].lines.every((l) => l.level == null)).toBe(
      true,
    );
  });

  it("recognizes chapter keywords even without font information", () => {
    const pages = [
      page(1, [
        line("الفصل الثاني"),
        line(sentence(1)),
        line("Chapter 3"),
        line(sentence(2)),
      ]),
    ];
    const levels = detectHeadings(pages)[0].lines.map((l) => l.level ?? null);
    expect(levels).toEqual([0, null, 0, null]);
  });

  it("needs a number or ordinal after the keyword (a wrapped body line is not a heading)", () => {
    const pages = [
      page(1, [
        line("الوحدة الأساسية للخلية"),
        line("Unit of measurement"),
        line("Chapter 3: Cell structure"),
        line("الوحدة الرابعة"),
      ]),
    ];
    const levels = detectHeadings(pages)[0].lines.map((l) => l.level ?? null);
    expect(levels).toEqual([null, null, 0, 0]);
  });
});

describe("chunkDocument", () => {
  it("returns [] for an empty document", () => {
    expect(chunkDocument({ pages: [], ...opts })).toEqual([]);
    expect(chunkDocument({ pages: [page(1, [])], ...opts })).toEqual([]);
  });

  it("keeps a short document in one chunk with its heading path and pages", () => {
    const chunks = chunkDocument({
      pages: [
        page(3, [
          line("Cell structure", 20),
          line(sentence(1)),
          line(sentence(2)),
        ]),
        page(4, [line(sentence(3))]),
      ],
      ...opts,
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({
      chunkIndex: 0,
      headingPath: ["Cell structure"],
      pageStart: 3,
      pageEnd: 4,
      overlapChars: 0,
      language: "en",
    });
    expect(chunks[0].content).toBe([1, 2, 3].map(sentence).join(" "));
    expect(chunks[0].tokenCount).toBe(countTokens(chunks[0].content));
  });

  it("never exceeds maxTokens and never cuts a sentence", () => {
    const sentences = Array.from({ length: 30 }, (_, i) => sentence(i));
    const chunks = chunkDocument({
      pages: [
        page(
          1,
          sentences.map((s) => line(s)),
        ),
      ],
      ...opts,
    });
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) {
      expect(c.tokenCount).toBeLessThanOrEqual(opts.maxTokens);
      // every chunk is made of whole sentences
      expect(
        splitSentences(c.content).every((s) => sentences.includes(s)),
      ).toBe(true);
    }
    expect(chunks.map((c) => c.chunkIndex)).toEqual(chunks.map((_, i) => i));
  });

  it("overlaps consecutive chunks by whole sentences within ~15% and records overlapChars", () => {
    const sentences = Array.from({ length: 30 }, (_, i) => sentence(i));
    const chunks = chunkDocument({
      pages: [
        page(
          1,
          sentences.map((s) => line(s)),
        ),
      ],
      ...opts,
    });
    for (let i = 1; i < chunks.length; i++) {
      const overlap = chunks[i].content.slice(0, chunks[i].overlapChars).trim();
      expect(overlap.length).toBeGreaterThan(0);
      expect(chunks[i - 1].content.endsWith(overlap)).toBe(true);
      expect(countTokens(overlap)).toBeLessThanOrEqual(
        Math.ceil(opts.maxTokens * opts.overlap),
      );
    }
    // removing the overlap rebuilds the text exactly once
    expect(rebuild(chunks)).toBe(sentences.join(" "));
  });

  it("starts a new chunk at each heading, without overlap across sections", () => {
    // sections too big to merge (4 sentences each, ~140 tokens together)
    const chunks = chunkDocument({
      pages: [
        page(1, [
          line("Chapter 1", 26),
          line("Cells", 20),
          ...[1, 2, 3, 4].map((i) => line(sentence(i))),
          line("Tissues", 20),
          ...[5, 6, 7, 8].map((i) => line(sentence(i))),
        ]),
        page(2, [line("Chapter 2", 26), line(sentence(3))]),
      ],
      ...opts,
    });
    expect(
      chunks.map((c) => [c.headingPath, c.overlapChars, c.pageStart]),
    ).toEqual([
      [["Chapter 1", "Cells"], 0, 1],
      [["Chapter 1", "Tissues"], 0, 1],
      [["Chapter 2"], 0, 2],
    ]);
  });

  it("merges a heading wrapped over two lines, but not a long list of headings", () => {
    const topic = (i) => `Topic number ${i} of this chapter in detail`;
    const chunks = chunkDocument({
      pages: [
        page(1, [
          line("Cell structure and", 20),
          line("function", 20),
          ...[1, 3, 4, 5].map((i) => line(sentence(i))),
          ...[1, 2, 3, 4].map((i) => line(topic(i), 20)),
          ...[2, 6, 7].map((i) => line(sentence(i))),
        ]),
      ],
      ...opts,
    });
    expect(chunks).toHaveLength(2);
    expect(chunks[0].headingPath).toEqual(["Cell structure and function"]);
    // the four topic lines (~170 chars together) are not glued into one heading
    expect(chunks[1].headingPath).toHaveLength(1);
    expect(chunks[1].headingPath[0].length).toBeLessThan(120);
  });

  it("hard-wraps a single sentence longer than maxTokens on word boundaries", () => {
    const huge = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkDocument({ pages: [page(1, [line(huge)])], ...opts });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks)
      expect(c.tokenCount).toBeLessThanOrEqual(opts.maxTokens);
    expect(rebuild(chunks)).toBe(huge);
  });

  it("joins wrapped PDF lines of one paragraph with spaces", () => {
    const chunks = chunkDocument({
      pages: [
        page(1, [
          line("Mitochondria are the site of aerobic"),
          line("respiration in the cell."),
        ]),
      ],
      ...opts,
    });
    expect(chunks[0].content).toBe(
      "Mitochondria are the site of aerobic respiration in the cell.",
    );
  });

  it("puts a contextual header into embeddingText only", () => {
    const [chunk] = chunkDocument({
      pages: [
        page(1, [line("Chapter 1", 26), line("Cells", 20), line(sentence(1))]),
      ],
      ...opts,
    });
    expect(chunk.embeddingText).toBe(
      `Course: Biology 101\nMaterial: Cells\nSection: Chapter 1 > Cells\n\n${sentence(1)}`,
    );
    expect(chunk.content).toBe(sentence(1));
  });

  it("omits the Section line when there is no heading", () => {
    const [chunk] = chunkDocument({
      pages: [page(1, [line(sentence(1))])],
      ...opts,
    });
    expect(chunk.embeddingText).toBe(
      `Course: Biology 101\nMaterial: Cells\n\n${sentence(1)}`,
    );
  });

  it("cleans file-name noise out of the material title in the header", () => {
    const [chunk] = chunkDocument({
      pages: [page(1, [line(sentence(1))])],
      ...opts,
      materialTitle: "Chapter_4_v8.0_r1.pdf",
    });
    expect(chunk.embeddingText.split("\n")[1]).toBe(
      "Material: Chapter 4 v8.0 r1",
    );
  });

  it("detects Arabic and mixed chunks", () => {
    const ar = "تعد فئة صعوبات التعلم أكبر فئات التربية الخاصة في المدارس.";
    const chunks = chunkDocument({
      pages: [
        page(1, [line("الفصل الأول", 26), line(ar)]),
        page(2, [
          line("الفصل الثاني", 26),
          line(
            `${ar} Learning Disabilities are the largest category in special education.`,
          ),
        ]),
      ],
      ...opts,
    });
    expect(chunks.map((c) => c.language)).toEqual(["ar", "mixed"]);
  });
});

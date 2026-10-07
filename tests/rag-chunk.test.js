import { describe, it, expect } from "vitest";
import { chunkBlocks } from "@/lib/ai/rag/chunk";
import { countTokens } from "@/lib/ai/tokens";

const sentence = (n) =>
  `Sentence number ${n} explains one small idea about cells and energy.`;
const longText = (count) =>
  Array.from({ length: count }, (_, i) => sentence(i + 1)).join(" ");

describe("chunkBlocks", () => {
  it("keeps one block as one chunk with its pages and heading path", () => {
    const chunks = chunkBlocks([
      {
        text: "Mitochondria produce ATP through aerobic respiration, which is essential for the cell and for every organism that depends on oxygen to release energy from food. ".repeat(
          3,
        ),
        pageStart: 4,
        pageEnd: 4,
        headingPath: ["Cell biology"],
      },
    ]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({
      chunkIndex: 0,
      pageStart: 4,
      pageEnd: 4,
      headingPath: ["Cell biology"],
      overlapChars: 0,
      language: "en",
    });
  });

  it("merges tiny blocks into the next one and spans their pages", () => {
    const chunks = chunkBlocks([
      { text: "Chapter 2", pageStart: 3, headingPath: ["Chapter 2"] },
      {
        text: "Overview of the topic.",
        pageStart: 4,
        headingPath: ["Overview"],
      },
    ]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toBe("Chapter 2\n\nOverview of the topic.");
    expect(chunks[0].pageStart).toBe(3);
    expect(chunks[0].pageEnd).toBe(4);
    expect(chunks[0].headingPath).toEqual(["Chapter 2"]);
  });

  it("does not merge blocks that are already big enough", () => {
    const big = longText(12);
    const chunks = chunkBlocks(
      [
        { text: big, pageStart: 1 },
        { text: big, pageStart: 2 },
      ],
      { maxTokens: 500, minTokens: 50 },
    );
    expect(chunks.map((c) => c.pageStart)).toEqual([1, 2]);
  });

  it("splits an oversized block on sentence boundaries, within budget, with overlap", () => {
    const text = longText(80);
    const chunks = chunkBlocks([{ text, pageStart: 7, pageEnd: 9 }], {
      maxTokens: 120,
      overlap: 0.15,
    });
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) {
      expect(countTokens(c.content)).toBeLessThanOrEqual(120);
      expect(c.content.trimEnd().endsWith(".")).toBe(true); // never mid-sentence
      expect(c.pageStart).toBe(7);
      expect(c.pageEnd).toBe(9);
    }
    expect(chunks[0].overlapChars).toBe(0);
    expect(chunks[1].overlapChars).toBeGreaterThan(0);
    // overlap is a repeat of the previous chunk's tail
    const overlap = chunks[1].content.slice(0, chunks[1].overlapChars).trim();
    expect(chunks[0].content.trim().endsWith(overlap)).toBe(true);
  });

  it("rebuilds the original text once when the overlap is removed", () => {
    const text = longText(60);
    const chunks = chunkBlocks([{ text }], { maxTokens: 100, overlap: 0.15 });
    const rebuilt = chunks
      .map((c) => c.content.slice(c.overlapChars).trim())
      .join(" ");
    expect(rebuilt.replace(/\s+/g, " ")).toBe(text);
  });

  it("splits Arabic on Arabic sentence marks", () => {
    const sentenceAr = (n) =>
      `الجملة رقم ${n} تشرح فكرة صغيرة عن الخلية والطاقة؟ `;
    const text = Array.from({ length: 60 }, (_, i) => sentenceAr(i + 1)).join(
      "",
    );
    const chunks = chunkBlocks([{ text }], { maxTokens: 100 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.language === "ar")).toBe(true);
    expect(chunks.every((c) => c.content.trimEnd().endsWith("؟"))).toBe(true);
  });

  it("wraps on words when one sentence is over budget", () => {
    const text = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkBlocks([{ text }], { maxTokens: 80 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(countTokens(c.content)).toBeLessThanOrEqual(80);
    }
  });

  it("skips empty blocks and numbers chunks from 0", () => {
    const chunks = chunkBlocks([
      { text: "   " },
      { text: "A real slide with some content." },
    ]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].chunkIndex).toBe(0);
  });

  it("returns nothing for no blocks", () => {
    expect(chunkBlocks([])).toEqual([]);
  });
});

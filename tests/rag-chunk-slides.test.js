import { describe, it, expect } from "vitest";
import { chunkDocument, detectHeadings } from "@/lib/ai/rag/chunk";

// Slide decks exported to PDF: body text 24pt, bullets often a bit larger, slide titles ~44pt,
// bullets drawn with the private-use glyph U+F0A7.
const BODY = 24;
const BULLET = "";
const line = (text, size = BODY) => ({ text, size });
const page = (n, lines) => ({
  page: n,
  lines,
  text: lines.map((l) => l.text).join("\n"),
});
const body = (i) =>
  line(`Routers exchange link costs with their neighbours in step ${i}.`);

const opts = {
  courseTitle: "Networks",
  materialTitle: "Chapter 5.pdf",
  maxTokens: 120,
  overlap: 0.15,
};

const headings = (pages) =>
  detectHeadings(pages)
    .flatMap((p) => p.lines)
    .filter((l) => l.level != null)
    .map((l) => l.text);

describe("detectHeadings on slides", () => {
  it("never treats a bullet line as a heading, even in a larger font", () => {
    const pages = [
      page(1, [
        line("Routing protocols", 44),
        ...[1, 2, 3, 4].map(body),
        line(`${BULLET} forwarding: move packets`, 28),
        line("• link state", 28),
        line("- distance vector", 28),
      ]),
    ];
    expect(headings(pages)).toEqual(["Routing protocols"]);
  });

  it("treats the wrapped lines of a bullet (same font size) as part of it", () => {
    const pages = [
      page(1, [
        line("Network layer roadmap", 44),
        ...[1, 2, 3, 4].map(body),
        line(`${BULLET} Internet Control Message`, 32),
        line("Protocol", 32),
        line("Graph abstraction", 44),
        body(5),
      ]),
    ];
    expect(headings(pages)).toEqual([
      "Network layer roadmap",
      "Graph abstraction",
    ]);
  });
});

describe("chunkDocument on slides", () => {
  // Ten slides: a title and two short lines each (~35 tokens per slide).
  const deck = Array.from({ length: 10 }, (_, i) =>
    page(i + 1, [
      line(`Slide topic ${i + 1}`, 44),
      line(`${BULLET} first point of slide ${i + 1} about routing`),
      line(`${BULLET} second point of slide ${i + 1} about costs`),
    ]),
  );

  it("merges small neighbouring sections up to the token budget", () => {
    const chunks = chunkDocument({ pages: deck, ...opts });
    expect(chunks.length).toBeLessThanOrEqual(4);
    for (const c of chunks) expect(c.tokenCount).toBeLessThanOrEqual(120);
    expect(chunks[0].pageEnd).toBeGreaterThan(chunks[0].pageStart);
  });

  it("keeps every slide title and line in the merged content, in order", () => {
    const chunks = chunkDocument({ pages: deck, ...opts });
    // a title that starts a merged run is its heading path, the others are in the content
    const all = chunks
      .map((c) => `${c.headingPath.join(" ")}\n${c.content}`)
      .join("\n");
    let at = -1;
    for (let i = 1; i <= 10; i++) {
      const pos = all.indexOf(`Slide topic ${i}`, at + 1);
      expect(pos).toBeGreaterThan(at);
      expect(all).toContain(`second point of slide ${i} about costs`);
      at = pos;
    }
    // the first slide's title is the chunk's heading, the later ones stay in the text
    expect(chunks[0].headingPath).toEqual(["Slide topic 1"]);
    expect(chunks[0].content).not.toMatch(/^Slide topic 1/);
  });

  it("maps each merged slide's text to its own page", () => {
    const chunks = chunkDocument({ pages: deck, ...opts });
    const withSlide3 = chunks.find((c) => c.content.includes("slide 3 "));
    expect(withSlide3.pageStart).toBeLessThanOrEqual(3);
    expect(withSlide3.pageEnd).toBeGreaterThanOrEqual(3);
  });

  it("does not merge across a chapter heading", () => {
    const chunks = chunkDocument({
      pages: [
        page(1, [line("Chapter 4", 54), line("Data plane", 44), body(1)]),
        page(2, [line("Chapter 5", 54), line("Control plane", 44), body(2)]),
      ],
      ...opts,
    });
    expect(chunks.map((c) => c.headingPath)).toEqual([
      ["Chapter 4", "Data plane"],
      ["Chapter 5", "Control plane"],
    ]);
  });

  it("leaves sections that are already large on their own", () => {
    const big = (n, title, from) =>
      page(n, [
        line(title, 44),
        ...Array.from({ length: 5 }, (_, i) => body(from + i)),
      ]);
    const chunks = chunkDocument({
      pages: [big(1, "Link state", 0), big(2, "Distance vector", 10)],
      ...opts,
    });
    expect(chunks.map((c) => c.headingPath)).toEqual([
      ["Link state"],
      ["Distance vector"],
    ]);
  });
});

import { describe, it, expect } from "vitest";
import { extractPdf, PdfError } from "@/lib/ai/rag/extract/pdf";

const escape = (s) => s.replace(/[\\()]/g, "\\$&");

/** Minimal text PDF: one page per entry, each a list of lines. */
function buildPdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const catalog = add("<< /Type /Catalog /Pages 2 0 R >>");
  add(""); // pages, filled below
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids = [];
  for (const lines of pages) {
    const stream =
      "BT /F1 12 Tf 14 TL 40 760 Td " +
      lines.map((l) => `(${escape(l)}) Tj T*`).join(" ") +
      " ET";
    const content = add(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
    const page = add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`,
    );
    kids.push(`${page} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

const TITLES = ["Cells", "Energy", "Genes", "Proteins"];
const body = (n) => [
  `Topic ${TITLES[n - 1]}`,
  `Mitochondria are the site of aerobic respiration number ${n}.`,
  `They produce ATP for cell ${TITLES[n - 1]}.`,
];

describe("extractPdf", () => {
  it("returns one page per PDF page with the first line as a slide title", async () => {
    const { pages, pageCount } = await extractPdf(
      buildPdf([body(1), body(2), body(3)]),
    );
    expect(pageCount).toBe(3);
    expect(pages.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(pages[1].title).toBe("Topic Energy");
    expect(pages[1].text).toContain("aerobic respiration number 2");
  });

  it("removes running footers whose page number changes, and bare page numbers", async () => {
    const withFooter = (n) => [...body(n), `Deck name ${n}`, `${n}`];
    const { pages } = await extractPdf(buildPdf([1, 2, 3, 4].map(withFooter)));
    for (const page of pages) {
      expect(page.text).not.toContain("Deck name");
      expect(page.text.split("\n").at(-1)).toMatch(/^They produce ATP/);
    }
  });

  it("returns no pages for a PDF without a text layer (needs OCR)", async () => {
    const { pages, pageCount } = await extractPdf(buildPdf([[], [], []]));
    expect(pageCount).toBe(3);
    expect(pages).toEqual([]);
  });

  it("rejects data that is not a PDF", async () => {
    await expect(extractPdf(Buffer.from("not a pdf"))).rejects.toBeInstanceOf(
      PdfError,
    );
  });
});

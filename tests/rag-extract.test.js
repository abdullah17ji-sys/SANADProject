import { describe, it, expect } from "vitest";
import { sniffFormat } from "@/lib/ai/rag/extract/sniff";
import { assembleLines } from "@/lib/ai/rag/extract/layout";
import {
  repairArabicGlyphs,
  isReversedArabic,
  reverseArabicWords,
} from "@/lib/ai/rag/extract/arabic";
import { stripRepeatedLines } from "@/lib/ai/rag/extract/clean-pages";
import { pageQuality, needsOcr } from "@/lib/ai/rag/extract/quality";
import {
  extractPdf,
  extractMaterial,
  ExtractError,
} from "@/lib/ai/rag/extract";
import { bytes, makePdf, zipBytes } from "./fixtures/pdf";
import { buildPptx, para, shape, slideXml } from "./fixtures/pptx";

/** A pdf.js text item: x, y = baseline origin; w = advance width; h = font size. */
const item = (str, x, y, w, h = 16, extra = {}) => ({
  str,
  transform: [h, 0, 0, h, x, y],
  width: w,
  height: h,
  hasEOL: false,
  dir: "ltr",
  ...extra,
});
const eol = (x, y) => ({ ...item("", x, y, 0, 0), hasEOL: true });

describe("sniffFormat (never trust the file extension)", () => {
  it("recognizes a PDF by its magic bytes", () => {
    expect(sniffFormat(bytes("%PDF-1.7\n..."))).toBe("pdf");
  });
  it("tolerates junk before the PDF header (allowed by the spec)", () => {
    expect(sniffFormat(bytes("\n\r  %PDF-1.4"))).toBe("pdf");
  });
  it("recognizes Office files (zip) renamed to .pdf", () => {
    expect(sniffFormat(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]))).toBe(
      "zip",
    );
  });
  it("returns unknown for anything else", () => {
    expect(sniffFormat(bytes("hello"))).toBe("unknown");
    expect(sniffFormat(new Uint8Array())).toBe("unknown");
  });
});

describe("assembleLines (rebuild lines and spaces from pdf.js items)", () => {
  it("inserts a space between separate RTL word items on the same line", () => {
    const lines = assembleLines([
      eol(337, 618),
      item("التربية", 337.1, 618.9, 39.6, 22.1, { dir: "rtl" }),
      item("الخاصة", 282.1, 618.9, 51.6, 22.1, { dir: "rtl" }),
      item("-", 273.5, 618.9, 5.3, 22.1),
      item("مقدمة", 226.7, 618.9, 43.4, 22.1, { dir: "rtl" }),
    ]);
    expect(lines.map((l) => l.text)).toEqual(["التربية الخاصة - مقدمة"]);
  });

  it("does not split touching items (punctuation glued to the word)", () => {
    const lines = assembleLines([
      item("مقدمة", 282.4, 497.7, 30.3, 16.1, { dir: "rtl" }),
      item("عامة", 257.6, 497.7, 22.2, 16.1, { dir: "rtl" }),
      item(".", 255, 497.7, 2.6, 16.1),
    ]);
    expect(lines[0].text).toBe("مقدمة عامة.");
  });

  it("keeps explicit space items without doubling them", () => {
    const lines = assembleLines([
      item("Special Education", 168.1, 585.8, 128, 22.1),
      item(" ", 296.1, 585.8, 3.5, 0),
      item("-", 299.6, 585.8, 5.3, 22.1),
      item(" ", 304.9, 585.8, 3.4, 0),
      item("Introduction", 308.3, 585.8, 91.6, 22.1),
    ]);
    expect(lines[0].text).toBe("Special Education - Introduction");
  });

  it("starts a new line on hasEOL or a baseline change, and records font size", () => {
    const lines = assembleLines([
      item("Title", 72, 700, 40, 24),
      { ...item("Body one", 72, 660, 60, 12), hasEOL: true },
      item("Body two", 72, 646, 60, 12),
    ]);
    expect(lines).toEqual([
      { text: "Title", size: 24 },
      { text: "Body one", size: 12 },
      { text: "Body two", size: 12 },
    ]);
  });

  it("drops empty lines", () => {
    expect(assembleLines([eol(1, 1), eol(1, 2)])).toEqual([]);
  });
});

describe("repairArabicGlyphs (font-mapping damage seen in real course PDFs)", () => {
  // The SANAD sample PDF extracts "المراجع" as "املراجع" and "الإعاقة" as "اإلعاقة".
  const reversedLigatureDoc =
    "اإلعاقة السمعية\nفئات اإلعاقة املختلفة\nاملراجع واألسر\nاالشراف العام";

  it("fixes reversed lam ligatures when the document shows the signature", () => {
    expect(repairArabicGlyphs(reversedLigatureDoc)).toBe(
      "الإعاقة السمعية\nفئات الإعاقة المختلفة\nالمراجع والأسر\nالاشراف العام",
    );
  });

  it("fixes the prefix و + reversed ligature", () => {
    expect(repairArabicGlyphs(`${reversedLigatureDoc}\nواملعلمين`)).toContain(
      "والمعلمين",
    );
  });

  it("leaves real words like كامل and أمل alone", () => {
    const out = repairArabicGlyphs(`${reversedLigatureDoc}\nكامل أمل شامل`);
    expect(out).toContain("كامل أمل شامل");
  });

  it("ignores a few typos in a long clean document (needs a density, not a count)", () => {
    const clean = `${"المراجع العلمية في التربية الخاصة كاملة ".repeat(800)}اإلعاقة اإلعاقة اإلعاقة فئةة فئةة فئةة املاء`;
    expect(repairArabicGlyphs(clean)).toBe(clean);
  });

  it("does nothing on a clean document (no signature)", () => {
    const clean = "المراجع امل كامل";
    expect(repairArabicGlyphs(clean)).toBe(clean);
  });

  it("removes tatweel that the font mapped to ة (only when the pattern is present)", () => {
    const doc =
      "تعةد فئةة صةةةةةةةةعوبةات التعلم أكبر فئةات التربيةة الخةاصةةةةةةة";
    expect(repairArabicGlyphs(doc)).toBe(
      "تعد فئة صعوبات التعلم أكبر فئات التربية الخاصة",
    );
  });

  it("keeps a normal word-final ة when the tatweel pattern is absent", () => {
    expect(repairArabicGlyphs("التربية الخاصة مقدمة")).toBe(
      "التربية الخاصة مقدمة",
    );
  });
});

describe("reversed visual-order Arabic", () => {
  const reversed =
    "ةيبرتلا ةصاخلا يف لافطلأا لصفلا لولأا ملعتلا تابوعص ".repeat(3);
  it("detects text stored in visual (reversed) order", () => {
    expect(isReversedArabic(reversed)).toBe(true);
    expect(
      isReversedArabic("التربية الخاصة في الأطفال الفصل الأول ".repeat(4)),
    ).toBe(false);
  });
  it("is not fooled by clean Arabic full of words ending in لا (review finding)", () => {
    const clean = "أولا مثلا فعلا قليلا إلا بلا كثيرا جدا هنا ".repeat(4);
    expect(isReversedArabic(clean)).toBe(false);
  });
  it("needs enough text to decide", () => {
    expect(isReversedArabic("ةيبرتلا ةصاخلا ملعتلا")).toBe(false);
  });
  it("reverses each Arabic word back and leaves Latin words alone", () => {
    expect(reverseArabicWords("ةيبرتلا ةصاخلا ESPE-201")).toBe(
      "التربية الخاصة ESPE-201",
    );
  });
  it("does not reverse Arabic-Indic numbers or punctuation", () => {
    expect(reverseArabicWords("لصفلا ١٢٣؟")).toBe("الفصل ١٢٣؟");
  });
});

describe("stripRepeatedLines (headers, footers, page numbers)", () => {
  const page = (n, body) => [
    `Course notes — ESPE-201`,
    ...body,
    `Page ${n} of 5`,
  ];

  it("removes lines repeated at the top/bottom of most pages, ignoring digits", () => {
    const bodies = ["Cells", "Tissues", "Organs", "Systems", "Organisms"];
    const pages = bodies.map((body, i) => page(i + 1, [body]));
    expect(stripRepeatedLines(pages)).toEqual(bodies.map((b) => [b]));
  });

  it("removes bare page numbers on the first/last line of a page", () => {
    expect(
      stripRepeatedLines([
        ["4", "Text", "- 4 -"],
        ["Text 2", "٥"],
      ]),
    ).toEqual([["Text"], ["Text 2"]]);
  });

  it("strips at most one page-number line per edge (numeric table cells stay)", () => {
    expect(stripRepeatedLines([["12", "13", "Text", "7", "8"]])).toEqual([
      ["13", "Text", "7"],
    ]);
  });

  it("keeps figure and table captions even when they sit at page edges", () => {
    const pages = ["cells", "tissues", "organs"].map((t, i) => [
      `About ${t}`,
      `More on ${t}`,
      `Figure ${i + 1}`,
    ]);
    expect(stripRepeatedLines(pages)).toEqual(pages);
  });

  it("keeps a line that repeats inside the body, not at an edge", () => {
    const pages = ["cells", "tissues", "organs"].map((t) => [
      `About ${t}`,
      `Why ${t} matter`,
      "Definition:",
      `More on ${t}`,
      `Summary of ${t}`,
    ]);
    expect(stripRepeatedLines(pages)).toEqual(pages);
  });

  it("does not strip anything from a 1-2 page document except page numbers", () => {
    expect(stripRepeatedLines([["Header", "Body"]])).toEqual([
      ["Header", "Body"],
    ]);
  });
});

describe("quality gate", () => {
  it("accepts a normal text page", () => {
    expect(
      pageQuality("This is a normal page of course text.".repeat(3)).ok,
    ).toBe(true);
  });
  it("rejects an empty / near-empty page", () => {
    expect(pageQuality("").ok).toBe(false);
    expect(pageQuality("12").ok).toBe(false);
  });
  it("rejects garbage (mostly non-letters)", () => {
    expect(pageQuality("@#$%^&*()_+{}|:<>?~`-=[]\\;',./".repeat(4)).ok).toBe(
      false,
    );
  });
  it("flags the document for OCR when more than 60% of pages are bad", () => {
    const good = "Readable course text about cells. ".repeat(3);
    expect(needsOcr(["", "", "", good, good])).toBe(false); // 60% bad = not more than 60%
    expect(needsOcr(["", "", "", "", good])).toBe(true);
    expect(needsOcr([])).toBe(true);
  });
});

describe("extractPdf", () => {
  it("returns cleaned pages with lines and font sizes", async () => {
    const result = await extractPdf(
      makePdf([
        ["Cell Biology", "Mitochondria produce energy for the cell."],
        ["Ribosomes build proteins from amino acids."],
      ]),
    );
    expect(result.pagesTotal).toBe(2);
    expect(result.needsOcr).toBe(false);
    expect(result.pages.map((p) => p.page)).toEqual([1, 2]);
    expect(result.pages[0].lines.map((l) => l.text)).toEqual([
      "Cell Biology",
      "Mitochondria produce energy for the cell.",
    ]);
    expect(result.pages[0].lines[0].size).toBe(12);
    expect(result.pages[1].text).toBe(
      "Ribosomes build proteins from amino acids.",
    );
  });

  it("reports progress per page", async () => {
    const seen = [];
    await extractPdf(
      makePdf([["Page one text here."], ["Page two text here."]]),
      {
        onPage: (done, total) => seen.push([done, total]),
      },
    );
    expect(seen).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it("flags a PDF with no text layer as needing OCR", async () => {
    const result = await extractPdf(makePdf([[], []]));
    expect(result.needsOcr).toBe(true);
  });

  it("rejects an Office file renamed to .pdf with reason not_pdf", async () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    await expect(extractPdf(zip)).rejects.toMatchObject({
      name: "ExtractError",
      reason: "not_pdf",
    });
  });

  it("refuses documents over the page limit before reading any page", async () => {
    const seen = [];
    const err = await extractPdf(makePdf([["a"], ["b"], ["c"]]), {
      maxPages: 2,
      onPage: (n) => seen.push(n),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect(err.reason).toBe("too_many_pages");
    expect(seen).toEqual([]);
  });

  it("rejects a corrupt PDF with reason corrupt_pdf", async () => {
    const err = await extractPdf(bytes("%PDF-1.4\ngarbage")).catch((e) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect(err.reason).toBe("corrupt_pdf");
  });
});

describe("extractMaterial", () => {
  it("reads a PPTX as one page per slide, the slide title as a larger line", async () => {
    const data = await buildPptx([
      {
        file: "slide1.xml",
        xml: slideXml(
          shape("title", para("Routing")),
          shape(
            null,
            para("Routers forward packets."),
            para("BGP links ASes."),
          ),
        ),
      },
      {
        file: "slide2.xml",
        xml: slideXml(shape(null, para("No title here."))),
      },
    ]);
    const result = await extractMaterial(new Uint8Array(data));
    expect(result.pagesTotal).toBe(2);
    expect(result.needsOcr).toBe(false);
    expect(result.pages[0].page).toBe(1);
    expect(result.pages[0].lines).toEqual([
      { text: "Routing", size: 2 },
      { text: "Routers forward packets.", size: 1 },
      { text: "BGP links ASes.", size: 1 },
    ]);
    expect(result.pages[1].lines).toEqual([
      { text: "No title here.", size: 1 },
    ]);
  });

  it("reads a PPTX by its bytes even when it is named .pdf", async () => {
    const data = await buildPptx([
      { file: "slide1.xml", xml: slideXml(shape("title", para("Hello"))) },
    ]);
    const result = await extractMaterial(new Uint8Array(data));
    expect(result.pages[0].text).toBe("Hello");
  });

  it("reads a PDF like extractPdf", async () => {
    const result = await extractMaterial(
      makePdf([["Hello world from a PDF page"]]),
    );
    expect(result.pagesTotal).toBe(1);
    expect(result.pages[0].text).toContain("Hello world");
  });

  it("rejects a zip that is not a presentation, and unknown bytes, as not_pdf", async () => {
    await expect(extractMaterial(zipBytes())).rejects.toMatchObject({
      reason: "not_pdf",
    });
    await expect(extractMaterial(bytes("plain text"))).rejects.toMatchObject({
      reason: "not_pdf",
    });
  });
});

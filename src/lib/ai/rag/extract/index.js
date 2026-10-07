import { getDocumentProxy } from "unpdf";
import { cleanText } from "@/lib/ai/rag/normalize";
import { sniffFormat } from "@/lib/ai/rag/extract/sniff";
import { assembleLines } from "@/lib/ai/rag/extract/layout";
import {
  repairArabicGlyphs,
  isReversedArabic,
  reverseArabicWords,
} from "@/lib/ai/rag/extract/arabic";
import { stripRepeatedLines } from "@/lib/ai/rag/extract/clean-pages";
import { needsOcr } from "@/lib/ai/rag/extract/quality";
import { extractPptx, PptxError } from "@/lib/ai/rag/extract/pptx";

/**
 * PDF / PPTX -> cleaned text per page (FR72). Server-only, no I/O besides parsing `data`.
 *
 * @typedef {{ text: string, size: number }} Line
 * @typedef {{ page: number, lines: Line[], text: string }} Page   page is 1-based
 * @typedef {{ pagesTotal: number, pages: Page[], needsOcr: boolean }} Extraction
 */

export class ExtractError extends Error {
  /** @param {"not_pdf" | "corrupt_pdf" | "encrypted_pdf" | "too_many_pages" | "too_large"} reason @param {string} [message] */
  constructor(reason, message = reason) {
    super(message);
    this.name = "ExtractError";
    this.reason = reason;
  }
}

// Bounds the work an uploaded file can cause (memory, time, embedding requests).
export const MAX_PAGES = 1000;

// Slide titles get a larger "font size" than the body, so the chunker treats them as headings.
const SLIDE_TITLE_SIZE = 2;
const SLIDE_BODY_SIZE = 1;

/**
 * Picks the extractor from the file's bytes, not its name: a PPTX renamed to ".pdf" is
 * read as a PPTX. Anything that is neither is `not_pdf`.
 * @param {Uint8Array} data
 * @param {{ onPage?: (done: number, total: number) => void, maxPages?: number }} [options]
 * @returns {Promise<Extraction>}
 */
export async function extractMaterial(data, options = {}) {
  if (sniffFormat(data) !== "zip") return extractPdf(data, options);

  let slides;
  try {
    ({ pages: slides } = await extractPptx(data));
  } catch (error) {
    if (!(error instanceof PptxError)) throw error;
    // A zip without ppt/presentation.xml is some other Office file (docx, xlsx, odp).
    throw new ExtractError(
      error.reason === "too_large" ? "too_large" : "not_pdf",
      error.message,
    );
  }
  const maxPages = options.maxPages ?? MAX_PAGES;
  if (slides.length > maxPages)
    throw new ExtractError("too_many_pages", `${slides.length} slides`);

  const pages = slides.map((slide) => {
    const lines = slide.text.split("\n").filter((t) => t.trim());
    return {
      page: slide.number,
      lines: lines.map((text, i) => ({
        text,
        size: i === 0 && slide.title ? SLIDE_TITLE_SIZE : SLIDE_BODY_SIZE,
      })),
      text: lines.join("\n"),
    };
  });
  await options.onPage?.(pages.length, pages.length);
  // Picture-only slides have no text; a deck with none at all ends up as needs_ocr.
  return { pagesTotal: pages.length, pages, needsOcr: false };
}

/**
 * @param {Uint8Array} data
 * @param {{ onPage?: (done: number, total: number) => void, maxPages?: number }} [options]
 * @returns {Promise<Extraction>}
 */
export async function extractPdf(data, { onPage, maxPages = MAX_PAGES } = {}) {
  const format = sniffFormat(data);
  if (format !== "pdf")
    throw new ExtractError("not_pdf", `expected a PDF, got ${format}`);

  let pdf;
  try {
    // pdf.js may detach the buffer it is given: pass a copy.
    // Untrusted input: no eval-compiled font code, no system font loading.
    pdf = await getDocumentProxy(new Uint8Array(data), {
      verbosity: 0,
      isEvalSupported: false,
      disableFontFace: true,
    });
  } catch (error) {
    throw new ExtractError(
      error?.name === "PasswordException" ? "encrypted_pdf" : "corrupt_pdf",
      error?.message,
    );
  }

  try {
    const pagesTotal = pdf.numPages;
    if (pagesTotal > maxPages)
      throw new ExtractError("too_many_pages", `${pagesTotal} pages`);
    /** @type {Line[][]} */
    let pages = [];
    for (let n = 1; n <= pagesTotal; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      pages.push(
        assembleLines(content.items)
          .map((l) => ({ ...l, text: cleanText(l.text) }))
          .filter((l) => l.text),
      );
      page.cleanup();
      await onPage?.(n, pagesTotal);
    }

    pages = repairDocument(pages);
    pages = stripRepeatedLines(pages, (l) => l.text);

    const result = pages.map((lines, i) => ({
      page: i + 1,
      lines,
      text: lines.map((l) => l.text).join("\n"),
    }));
    return {
      pagesTotal,
      pages: result,
      needsOcr: needsOcr(result.map((p) => p.text)),
    };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/**
 * Arabic repairs decide on the whole document (their signatures are counted globally) but
 * must keep the page/line structure, so the text is joined and split back.
 * @param {Line[][]} pages
 */
function repairDocument(pages) {
  const PAGE_BREAK = "\f";
  let text = pages
    .map((lines) => lines.map((l) => l.text).join("\n"))
    .join(`\n${PAGE_BREAK}\n`);
  if (isReversedArabic(text)) text = reverseArabicWords(text);
  text = repairArabicGlyphs(text);

  const repaired = text
    .split(`\n${PAGE_BREAK}\n`)
    .map((p) => (p ? p.split("\n") : []));
  return pages.map((lines, i) =>
    lines.map((l, j) => ({ ...l, text: repaired[i]?.[j] ?? l.text })),
  );
}

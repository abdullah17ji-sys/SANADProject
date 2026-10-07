import { extractText, getDocumentProxy } from "unpdf";
import { cleanText } from "@/lib/ai/rag/normalize";

/** PDF to one page per PDF page. Scanned PDFs (mostly empty pages) return no pages. */

export const PDF_LIMITS = { maxPages: 500 };

const BAD_PAGE_RATIO = 0.6;
const MIN_PAGES_TO_STRIP = 4;
const SLIDE_LIKE_MEDIAN_CHARS = 900;
const MAX_TITLE_CHARS = 100;

export class PdfError extends Error {
  /** @param {"invalid" | "too_large"} reason */
  constructor(reason, message) {
    super(message ?? `PDF could not be read: ${reason}`);
    this.name = "PdfError";
    this.reason = reason;
  }
}

// Private-use glyphs are how Symbol / Wingdings bullets come out of PDF text.
const PRIVATE_USE = /[-]/g;

const signature = (line) =>
  line.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

function toLines(pageText) {
  return cleanText(pageText.replace(PRIVATE_USE, ""))
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Drops lines that repeat at the top or bottom of most pages (running headers, footers, page numbers). */
function stripRunningLines(pages) {
  const counts = new Map();
  const edge = (lines) => [...lines.slice(0, 2), ...lines.slice(-2)];
  for (const lines of pages) {
    for (const sig of new Set(edge(lines).map(signature))) {
      counts.set(sig, (counts.get(sig) ?? 0) + 1);
    }
  }
  const threshold = Math.max(MIN_PAGES_TO_STRIP, Math.ceil(pages.length * 0.5));
  const repeated = new Set(
    [...counts].filter(([, n]) => n >= threshold).map(([sig]) => sig),
  );

  return pages.map((lines) => {
    const tail = new Set([...lines.slice(0, 2), ...lines.slice(-2)]);
    return lines.filter(
      (line) =>
        !(tail.has(line) && repeated.has(signature(line))) &&
        !(tail.has(line) && /^\d{1,4}$/.test(line)),
    );
  });
}

function isBadPage(text) {
  const visible = text.replace(/\s/g, "");
  if (visible.length < 20) return true;
  const letters = visible.match(/\p{L}/gu)?.length ?? 0;
  return letters / visible.length < 0.5;
}

/**
 * @param {Buffer | Uint8Array} data  the .pdf file
 * @returns {Promise<{ pages: import("./pptx").ExtractedPage[], pageCount: number }>}
 */
export async function extractPdf(data) {
  let totalPages;
  let rawPages;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(data));
    ({ totalPages, text: rawPages } = await extractText(pdf, {
      mergePages: false,
    }));
  } catch {
    throw new PdfError("invalid", "Not a readable PDF file");
  }
  if (totalPages > PDF_LIMITS.maxPages) {
    throw new PdfError("too_large", "Too many pages");
  }

  const lines = stripRunningLines(rawPages.map(toLines));
  const texts = lines.map((pageLines) => pageLines.join("\n"));

  const bad = texts.filter(isBadPage).length;
  if (!texts.length || bad / texts.length > BAD_PAGE_RATIO) {
    return { pages: [], pageCount: totalPages };
  }

  // Exported slide decks have short pages whose first line is the slide title.
  const slideLike =
    median(texts.filter(Boolean).map((t) => t.length)) <
    SLIDE_LIKE_MEDIAN_CHARS;

  const pages = texts.map((text, i) => {
    const first = lines[i][0] ?? "";
    const title =
      slideLike && first.length <= MAX_TITLE_CHARS && !/[.:؟?!]$/.test(first)
        ? first
        : "";
    return { number: i + 1, title, text };
  });
  return { pages, pageCount: totalPages };
}

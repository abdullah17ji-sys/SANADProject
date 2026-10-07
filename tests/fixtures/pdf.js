/** Test fixtures: tiny PDFs built in memory (no binary files in the repo). */

export const bytes = (s) => new TextEncoder().encode(s);

/**
 * Minimal valid PDF, one Helvetica 12pt text line per entry; `[]` makes a page with no
 * text layer (like a scan). pdf.js rebuilds the missing xref table.
 * @param {string[][]} pagesLines
 */
export function makePdf(pagesLines) {
  const objs = [];
  const pageIds = pagesLines.map((_, i) => 4 + i * 2);
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pagesLines.forEach((lines, i) => {
    const stream = lines
      .map((l, j) => `BT /F1 12 Tf 72 ${720 - j * 20} Td (${l}) Tj ET`)
      .join("\n");
    objs[pageIds[i]] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`;
    objs[pageIds[i] + 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  for (let id = 1; id < objs.length; id++)
    out += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  return bytes(`${out}trailer\n<< /Root 1 0 R /Size ${objs.length} >>\n%%EOF`);
}

/** The bytes at the start of every docx / pptx / xlsx (a zip). */
export const zipBytes = () => new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);

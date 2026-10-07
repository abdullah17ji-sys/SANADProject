/**
 * File type from the bytes, not the name: instructors upload Office files renamed to
 * ".pdf" (seen with a real PPTX), and the DB `type` column only reflects the upload form.
 *
 * @param {Uint8Array} data
 * @returns {"pdf" | "zip" | "unknown"}
 */
export function sniffFormat(data) {
  if (
    data[0] === 0x50 &&
    data[1] === 0x4b &&
    data[2] === 0x03 &&
    data[3] === 0x04
  )
    return "zip"; // docx / pptx / xlsx
  // The PDF spec lets readers accept junk before "%PDF-"; pdf.js looks in the first 1 KB.
  const head = new TextDecoder("latin1").decode(data.subarray(0, 1024));
  return head.includes("%PDF-") ? "pdf" : "unknown";
}

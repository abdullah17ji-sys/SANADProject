/**
 * How the lessons page shows a material. The file's own extension and type win over the
 * material's label, because only they say what the browser can actually display:
 * a frame showing a .pptx makes the browser download it instead.
 *
 * @param {{ type: string, fileName?: string | null, mimeType?: string | null }} material
 * @returns {"pdf" | "slides" | "video" | "image" | "file"}
 */
export function viewerKind(material) {
  const ext =
    String(material.fileName ?? "")
      .toLowerCase()
      .match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  const mime = String(material.mimeType ?? "").toLowerCase();

  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "pptx" || mime.includes("presentationml")) return "slides";
  if (
    ["mp4", "webm", "ogg", "mov", "m4v"].includes(ext) ||
    mime.startsWith("video/")
  )
    return "video";
  if (
    ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg"].includes(ext) ||
    mime.startsWith("image/")
  )
    return "image";
  // Nothing on the file itself: trust the label only for types browsers show reliably.
  if (!ext && !mime) {
    if (material.type === "pdf") return "pdf";
    if (material.type === "video") return "video";
    if (material.type === "image") return "image";
  }
  // .ppt, .docx, .xlsx, .zip, …: offered as a download, never put in a frame.
  return "file";
}

import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import { cleanText } from "@/lib/ai/rag/normalize";

/** PPTX to one page per slide: title, body, tables and speaker notes. Pictures and charts are skipped. */

export const PPTX_LIMITS = {
  maxSlides: 500,
  maxXmlBytes: 5 * 1024 * 1024,
  maxTotalXmlBytes: 60 * 1024 * 1024,
};

/**
 * @typedef {Object} ExtractedPage
 * @property {number} number      1-based slide number (presentation order)
 * @property {string} title
 * @property {string} text        title + body + tables + notes, ready to chunk
 */

export class PptxError extends Error {
  /** @param {"invalid" | "too_large"} reason */
  constructor(reason, message) {
    super(message ?? `PPTX could not be read: ${reason}`);
    this.name = "PptxError";
    this.reason = reason;
  }
}

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: false,
  parseTagValue: false,
  processEntities: true,
});

const SKIPPED_PLACEHOLDERS = new Set(["sldNum", "dt", "ftr", "hdr"]);
const TITLE_PLACEHOLDERS = new Set(["title", "ctrTitle"]);

const tagOf = (node) => Object.keys(node).find((k) => k !== ":@");
const kids = (node) => {
  const children = node[tagOf(node)];
  return Array.isArray(children) ? children : [];
};
const attr = (node, name) => node[":@"]?.[`@_${name}`];
const findAll = (nodes, tag) => nodes.filter((n) => tagOf(n) === tag);
const findFirst = (nodes, tag) => nodes.find((n) => tagOf(n) === tag);

/** First descendant with this tag. */
function descend(nodes, tag) {
  for (const n of nodes) {
    if (tagOf(n) === tag) return n;
    const found = descend(kids(n), tag);
    if (found) return found;
  }
  return null;
}

/** Text of one <a:p>, skipping auto-fields. */
function paragraphText(p) {
  let out = "";
  for (const n of kids(p)) {
    const tag = tagOf(n);
    if (tag === "a:br") out += "\n";
    else if (tag === "a:r") {
      for (const t of findAll(kids(n), "a:t")) {
        for (const leaf of kids(t)) out += leaf["#text"] ?? "";
      }
    }
  }
  return cleanText(out);
}

function bodyParagraphs(txBody) {
  if (!txBody) return [];
  return findAll(kids(txBody), "a:p").map(paragraphText).filter(Boolean);
}

function tableLines(tbl) {
  const lines = [];
  for (const tr of findAll(kids(tbl), "a:tr")) {
    const cells = findAll(kids(tr), "a:tc").map((tc) =>
      bodyParagraphs(findFirst(kids(tc), "a:txBody")).join(" "),
    );
    if (cells.some(Boolean)) lines.push(cells.join(" | "));
  }
  return lines;
}

function walk(nodes, acc) {
  for (const node of nodes) {
    const tag = tagOf(node);
    if (tag === "p:sp") {
      const ph = descend(kids(node), "p:ph");
      const type = ph ? attr(ph, "type") : undefined;
      if (type && SKIPPED_PLACEHOLDERS.has(type)) continue;
      if (acc.mode === "notes" && type !== "body") continue;
      const paragraphs = bodyParagraphs(findFirst(kids(node), "p:txBody"));
      if (!paragraphs.length) continue;
      if (acc.mode === "slide" && type && TITLE_PLACEHOLDERS.has(type)) {
        acc.title.push(...paragraphs);
      } else {
        acc.body.push(...paragraphs);
      }
    } else if (tag === "p:graphicFrame" && acc.mode === "slide") {
      const tbl = descend(kids(node), "a:tbl");
      if (tbl) acc.body.push(...tableLines(tbl));
    } else if (tag === "p:grpSp" || tag === "p:spTree" || tag === "p:cSld") {
      walk(kids(node), acc);
    }
  }
}

function parseXml(xml) {
  try {
    return parser.parse(xml);
  } catch {
    throw new PptxError("invalid", "A slide XML part is malformed");
  }
}

function extractShapes(xml, mode) {
  const acc = { mode, title: [], body: [] };
  const doc = parseXml(xml);
  const root = findFirst(doc, mode === "slide" ? "p:sld" : "p:notes");
  if (root) walk(kids(root), acc);
  return acc;
}

function resolvePath(baseDir, target) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = baseDir.split("/").filter(Boolean);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

function relationships(xml, baseDir) {
  const out = new Map();
  const doc = parseXml(xml);
  const root = findFirst(doc, "Relationships");
  for (const rel of findAll(root ? kids(root) : [], "Relationship")) {
    out.set(attr(rel, "Id"), {
      type: attr(rel, "Type") ?? "",
      path: resolvePath(baseDir, attr(rel, "Target") ?? ""),
    });
  }
  return out;
}

/**
 * @param {Buffer | Uint8Array | ArrayBuffer} data  the .pptx file
 * @returns {Promise<{ pages: ExtractedPage[], slideCount: number }>}
 */
export async function extractPptx(data) {
  let zip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new PptxError("invalid", "Not a valid PPTX (zip) file");
  }

  const read = async (path) => {
    const entry = zip.file(path);
    if (!entry) return null;
    const size = entry._data?.uncompressedSize;
    if (typeof size === "number" && size > PPTX_LIMITS.maxXmlBytes) {
      throw new PptxError("too_large", `${path} is too large`);
    }
    const text = await entry.async("string");
    totalBytes += text.length;
    if (totalBytes > PPTX_LIMITS.maxTotalXmlBytes) {
      throw new PptxError("too_large", "Presentation XML is too large");
    }
    return text;
  };
  let totalBytes = 0;

  const presentation = await read("ppt/presentation.xml");
  if (!presentation)
    throw new PptxError("invalid", "ppt/presentation.xml is missing");

  const presRels = relationships(
    (await read("ppt/_rels/presentation.xml.rels")) ?? "<Relationships/>",
    "ppt",
  );
  const root = findFirst(parseXml(presentation), "p:presentation");
  const idList = root ? findFirst(kids(root), "p:sldIdLst") : null;
  let slidePaths = findAll(idList ? kids(idList) : [], "p:sldId")
    .map((s) => presRels.get(attr(s, "r:id"))?.path)
    .filter(Boolean);
  if (!slidePaths.length) {
    slidePaths = Object.keys(zip.files)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  }
  if (slidePaths.length > PPTX_LIMITS.maxSlides) {
    throw new PptxError("too_large", "Too many slides");
  }

  const pages = [];
  for (const [i, path] of slidePaths.entries()) {
    const xml = await read(path);
    if (!xml) continue;
    const { title, body } = extractShapes(xml, "slide");

    let notes = [];
    const dir = path.slice(0, path.lastIndexOf("/"));
    const relsXml = await read(
      `${dir}/_rels/${path.slice(path.lastIndexOf("/") + 1)}.rels`,
    );
    if (relsXml) {
      for (const rel of relationships(relsXml, dir).values()) {
        if (!rel.type.endsWith("/notesSlide")) continue;
        const notesXml = await read(rel.path);
        if (notesXml) notes = extractShapes(notesXml, "notes").body;
      }
    }

    const titleText = title.join(" ").replace(/\s+/g, " ").trim();
    const text = [
      titleText,
      ...body,
      notes.length ? `Notes: ${notes.join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    pages.push({ number: i + 1, title: titleText, text });
  }

  return { pages, slideCount: slidePaths.length };
}

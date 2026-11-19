import JSZip from "jszip";
import { parseInline, parseMarkdown, runsText } from "./markdown.js";
import { courseLabels } from "./labels.js";

/**
 * Lesson notes as a PowerPoint (.pptx) "reading deck".
 *
 * Why PPTX: the SANAD lesson viewer (src/lib/learning/viewer-kind.js) displays only PDF, PPTX,
 * video and images inline; anything else (HTML, Markdown, DOCX) is offered as a download. PDF
 * would need a PDF engine with Arabic shaping and embedded fonts, which the app does not have.
 * A PPTX is rendered in the browser by pptx-preview as HTML text, so the browser shapes Arabic
 * correctly with system fonts, it opens in PowerPoint / Keynote / Google Slides, and the RAG
 * pipeline already extracts PPTX text (the course AI assistant can cite each slide).
 *
 * The deck: a cover, one or more slides per section of the lesson (split on # / ## headings and
 * paginated so text never overflows), then key points, examples, glossary, activity and summary.
 * Right-to-left decks set rtl="1" (PowerPoint). Every paragraph is also wrapped in an explicit
 * embedding — RLE..PDF for Arabic, LRE..PDF for English and code — because pptx-preview ignores
 * rtl and lays text out in the page direction: without it an English deck viewed in the Arabic
 * interface showed "} public class" and ".Reference".
 *
 * Pure: input in, Buffer out. No I/O.
 */

export const DECK_VERSION = 3; // 2: IBM Plex Sans Arabic + LTR embedding; 3: code indentation kept

const EMU = 914400; // per inch
const SLIDE_W = 12192000; // 13.333in, 16:9
const SLIDE_H = 6858000; // 7.5in

const MARGIN_X = Math.round(0.75 * EMU);
const BAR_W = Math.round(0.14 * EMU);
const TITLE_Y = Math.round(0.45 * EMU);
const TITLE_H = Math.round(0.95 * EMU);
const BODY_Y = Math.round(1.55 * EMU);
const BODY_H = SLIDE_H - BODY_Y - Math.round(0.5 * EMU);
const CONTENT_W = SLIDE_W - 2 * MARGIN_X;

/** Line budget of the body box and how much each style costs. Conservative on purpose. */
export const LAYOUT = {
  linesPerSlide: 14,
  paragraphGap: 0.3,
  charsPerLine: { body: 82, subheading: 66, quote: 78, code: 88, table: 82 },
  lineCost: { body: 1, subheading: 1.15, quote: 1, code: 0.8, table: 1 },
  maxParagraphLines: 5,
};

// The app's own UI font (loaded on every SANAD page, so the in-app viewer draws it exactly).
// Its Arabic family also covers Latin, so one face serves Arabic and English decks. Where it is
// not installed (a downloaded deck opened in PowerPoint) the viewer's default sans is used.
const FONT = "IBM Plex Sans Arabic";
const MONO = "Courier New";

// --- helpers ------------------------------------------------------------------------------

const RLE = "‫";
const PDF = "‬";
const LRE = "‪";

export function xmlEscape(text) {
  return String(text ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const hex = (color, fallback) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(color ?? ""));
  return (m ? m[1] : fallback).toUpperCase();
};

/** Blend two hex colours (0 = a, 1 = b). */
export function mix(a, b, t) {
  const pa = [0, 2, 4].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [0, 2, 4].map((i) => parseInt(b.slice(i, i + 2), 16));
  return pa
    .map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

function palette(brand = {}) {
  const background = hex(brand.backgroundColor, "F6F3EC");
  const text = hex(brand.textColor, "16201C");
  return {
    primary: hex(brand.primaryColor, "1F5C4A"),
    accent: hex(brand.accentColor, "E8B04B"),
    background,
    text,
    muted: mix(text, background, 0.38),
    paper: "FFFFFF",
  };
}

const estimateLines = (text, style) =>
  Math.max(1, Math.ceil([...String(text)].length / LAYOUT.charsPerLine[style]));

/** Splits runs into pieces of at most `max` characters, at sentence (else word) boundaries. */
export function splitRuns(runs, max) {
  const total = runsText(runs).length;
  if (total <= max) return [runs];
  const pieces = [];
  let current = [];
  let size = 0;
  const pushPiece = () => {
    if (current.length) pieces.push(current);
    current = [];
    size = 0;
  };
  for (const run of runs) {
    // Sentence-sized tokens, each keeping its trailing space.
    const tokens = run.text.match(/[^.!?؟。]+[.!?؟。]*\s*|[.!?؟。]+\s*/gu) ?? [run.text];
    for (let token of tokens) {
      while (token.length > max) {
        // A single sentence longer than a page: cut at the last space before the limit.
        const room = Math.max(1, max - size);
        let cut = token.lastIndexOf(" ", room);
        if (cut <= 0) cut = room;
        current.push({ ...run, text: token.slice(0, cut) });
        pushPiece();
        token = token.slice(cut).trimStart();
      }
      if (size + token.length > max && size > 0) pushPiece();
      if (token) {
        current.push({ ...run, text: token });
        size += token.length;
      }
    }
  }
  pushPiece();
  return pieces.map((piece) => {
    const copy = piece.map((r) => ({ ...r }));
    copy[copy.length - 1].text = copy[copy.length - 1].text.trimEnd();
    copy[0].text = copy[0].text.trimStart();
    return copy.filter((r) => r.text);
  });
}

// --- deck model ---------------------------------------------------------------------------

/**
 * @typedef {{ style: "body" | "subheading" | "quote" | "code" | "table", runs: object[],
 *   prefix?: string, depth?: number, ltr?: boolean, lines: number }} Para
 * @typedef {{ kind: "cover", eyebrow: string, title: string, subtitle: string }
 *   | { kind: "content", title: string, paras: Para[] }} SlideModel
 */

function para(style, runs, extra = {}) {
  const text = (extra.prefix ?? "") + runsText(runs);
  return { style, runs, ...extra, lines: estimateLines(text, style) * LAYOUT.lineCost[style] };
}

/** Blocks of one section to paragraphs, long ones split so every paragraph fits a slide. */
function blocksToParas(blocks) {
  const paras = [];
  const maxChars = LAYOUT.maxParagraphLines * LAYOUT.charsPerLine.body;
  const pushSplit = (style, runs, extra = {}) => {
    splitRuns(runs, maxChars).forEach((piece, i) =>
      paras.push(para(style, piece, i === 0 ? extra : { ...extra, prefix: extra.prefix ? "  " : undefined })),
    );
  };

  for (const block of blocks) {
    switch (block.type) {
      case "heading":
        paras.push(para("subheading", block.runs));
        break;
      case "paragraph":
        pushSplit("body", block.runs);
        break;
      case "bullet":
        pushSplit("body", block.runs, { prefix: block.depth > 0 ? "◦ " : "• ", depth: block.depth });
        break;
      case "number":
        pushSplit("body", block.runs, { prefix: `${block.index}. `, depth: block.depth });
        break;
      case "quote":
        pushSplit("quote", block.runs.map((r) => ({ ...r, italic: true })));
        break;
      case "code": {
        const width = LAYOUT.charsPerLine.code;
        for (const line of block.lines) {
          const pieces = line.length > width ? line.match(new RegExp(`.{1,${width}}`, "g")) : [line];
          for (const piece of pieces) {
            paras.push({
              style: "code",
              runs: [{ text: piece || " ", code: true }],
              ltr: true,
              lines: LAYOUT.lineCost.code,
            });
          }
        }
        break;
      }
      case "table": {
        const row = (cells, bold) =>
          cells.flatMap((cell, i) => [
            ...(i ? [{ text: "  ·  " }] : []),
            ...cell.map((r) => (bold ? { ...r, bold: true } : r)),
          ]);
        paras.push(para("table", row(block.header, true)));
        for (const cells of block.rows) pushSplit("table", row(cells, false));
        break;
      }
      default:
        break; // horizontal rules are just spacing on a slide
    }
  }
  return paras;
}

/** Paragraphs to as many slides as needed under one title. */
export function paginate(title, paras, labels) {
  const pages = [];
  let current = [];
  let used = 0;
  const gap = (p, before) => (!before ? 0 : p.style === "code" && before.style === "code" ? 0 : LAYOUT.paragraphGap);
  for (const p of paras) {
    const cost = p.lines + gap(p, current[current.length - 1]);
    // Never leave a sub-heading alone at the bottom of a slide.
    const last = current[current.length - 1];
    if (used + cost > LAYOUT.linesPerSlide && current.length) {
      const carry = last?.style === "subheading" ? [current.pop()] : [];
      if (current.length) pages.push(current);
      current = carry;
      used = carry.reduce((sum, c) => sum + c.lines, 0);
    }
    used += p.lines + gap(p, current[current.length - 1]);
    current.push(p);
  }
  if (current.length) pages.push(current);
  if (!pages.length) return [];
  return pages.map((page, i) => ({
    kind: "content",
    title: pages.length > 1 ? `${title} ${labels.continued(i + 1, pages.length)}` : title,
    paras: page,
  }));
}

/** Splits the lesson Markdown into sections on # and ## headings. */
function sections(markdown, lessonTitle, labels) {
  const blocks = parseMarkdown(markdown);
  const out = [];
  let current = { title: labels.introduction, blocks: [] };
  const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
  blocks.forEach((block, i) => {
    if (block.type === "heading" && block.level <= 2) {
      const title = runsText(block.runs).trim();
      // A leading "# Lesson title" repeats the cover.
      if (i === 0 && norm(title) === norm(lessonTitle)) return;
      if (current.blocks.length) out.push(current);
      current = { title, blocks: [] };
      return;
    }
    current.blocks.push(block);
  });
  if (current.blocks.length) out.push(current);
  return out;
}

/**
 * The slide model of a lesson deck (exported for tests and previews).
 * @param {{ language: "ar" | "en", lessonTitle: string, lessonNumber?: string,
 *   courseTitle?: string, moduleTitle?: string,
 *   content: import("zod").infer<typeof import("../schemas.js").LessonContentSchema> }} input
 * @returns {SlideModel[]}
 */
export function deckModel({ language, lessonTitle, lessonNumber = "", courseTitle = "", moduleTitle = "", content }) {
  const labels = courseLabels(language);
  const slides = [
    {
      kind: "cover",
      eyebrow: [courseTitle, moduleTitle].filter(Boolean).join("  ·  "),
      title: [lessonNumber, lessonTitle].filter(Boolean).join(" "),
      subtitle: content.readingMinutes ? labels.readingMinutes(content.readingMinutes) : "",
    },
  ];

  for (const section of sections(content.markdown, lessonTitle, labels)) {
    slides.push(...paginate(section.title, blocksToParas(section.blocks), labels));
  }

  if (content.keyPoints?.length) {
    const paras = content.keyPoints.map((point) => para("body", parseInline(point), { prefix: "• " }));
    slides.push(...paginate(labels.keyPoints, paras, labels));
  }

  for (const example of content.examples ?? []) {
    slides.push(
      ...paginate(`${labels.example}: ${example.title}`, blocksToParas(parseMarkdown(example.body)), labels),
    );
  }

  if (content.glossary?.length) {
    const paras = content.glossary.map((g) =>
      para("body", [{ text: g.term, bold: true }, { text: " — " }, ...parseInline(g.definition)]),
    );
    slides.push(...paginate(labels.glossary, paras, labels));
  }

  if (content.activity?.trim()) {
    slides.push(...paginate(labels.activity, blocksToParas(parseMarkdown(content.activity)), labels));
  }

  if (content.summary?.trim()) {
    slides.push(...paginate(labels.summary, blocksToParas(parseMarkdown(content.summary)), labels));
  }

  return slides;
}

// --- XML ----------------------------------------------------------------------------------

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CT = "application/vnd.openxmlformats-officedocument.presentationml";

function rels(items) {
  return (
    XML_HEAD +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join("") +
    "</Relationships>"
  );
}

function runXml(run, { size, color, lang, bold, font }) {
  const b = run.bold || bold ? ' b="1"' : "";
  const i = run.italic ? ' i="1"' : "";
  const face = run.code ? MONO : font;
  return (
    `<a:r><a:rPr lang="${lang}" sz="${size}"${b}${i} dirty="0">` +
    `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>` +
    `<a:latin typeface="${face}"/><a:ea typeface="${face}"/><a:cs typeface="${face}"/>` +
    `</a:rPr><a:t>${xmlEscape(run.text)}</a:t></a:r>`
  );
}

/** One paragraph, wrapped in an RLE..PDF (rtl) or LRE..PDF (ltr) embedding (see the file comment). */
function paragraphXml(runs, { rtl, size, color, lang, bold = false, font = FONT, spaceBefore = 0, indent = 0, align }) {
  const algn = align ?? (rtl ? "r" : "l");
  const margin = indent ? (rtl ? ` marR="${indent}"` : ` marL="${indent}"`) : "";
  const list = runs.filter((r) => r.text).map((r) => ({ ...r }));
  if (!list.length) list.push({ text: " " });
  // Explicit embedding both ways: viewers that ignore rtl="0"/"1" (pptx-preview) lay text out in
  // the PAGE direction, so an English line in an Arabic page would put "}" / ";" / "." on the
  // wrong side without its own LRE..PDF.
  list[0].text = (rtl ? RLE : LRE) + list[0].text;
  list[list.length - 1].text += PDF;
  return (
    `<a:p><a:pPr algn="${algn}"${rtl ? ' rtl="1"' : ' rtl="0"'}${margin}>` +
    `<a:lnSpc><a:spcPct val="112000"/></a:lnSpc>` +
    `<a:spcBef><a:spcPts val="${spaceBefore}"/></a:spcBef><a:buNone/></a:pPr>` +
    list.map((r) => runXml(r, { size, color, lang, bold, font })).join("") +
    `<a:endParaRPr lang="${lang}" sz="${size}" dirty="0"/></a:p>`
  );
}

let shapeId = 1;
const nextId = () => ++shapeId;

function rectXml(x, y, w, h, fill, name = "Accent") {
  const id = nextId();
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name} ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` +
    `<a:ln><a:noFill/></a:ln></p:spPr></p:sp>`
  );
}

function textBoxXml({ x, y, w, h, paragraphs, anchor = "t", title = false, name = "Text" }) {
  const id = nextId();
  const nv = title
    ? `<p:nvSpPr><p:cNvPr id="${id}" name="Title ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>`
    : `<p:nvSpPr><p:cNvPr id="${id}" name="${name} ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`;
  return (
    `<p:sp>${nv}<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
    `<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}" rtlCol="0"><a:noAutofit/></a:bodyPr>` +
    `<a:lstStyle/>${paragraphs.join("")}</p:txBody></p:sp>`
  );
}

function slideShell(background, shapes) {
  return (
    XML_HEAD +
    `<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${background}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
    `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
    shapes.join("") +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
  );
}

function coverXml(slide, colors, { rtl, lang }) {
  shapeId = 1;
  const bandH = Math.round(0.18 * EMU);
  const shapes = [
    rectXml(0, SLIDE_H - bandH, SLIDE_W, bandH, colors.accent, "Band"),
    textBoxXml({
      x: MARGIN_X,
      y: Math.round(1.3 * EMU),
      w: CONTENT_W,
      h: Math.round(0.6 * EMU),
      name: "Eyebrow",
      anchor: "b",
      paragraphs: [paragraphXml([{ text: slide.eyebrow || " " }], { rtl, lang, size: 1600, color: colors.accent, bold: true })],
    }),
    textBoxXml({
      x: MARGIN_X,
      y: Math.round(2.1 * EMU),
      w: CONTENT_W,
      h: Math.round(2.6 * EMU),
      title: true,
      anchor: "ctr",
      paragraphs: [paragraphXml([{ text: slide.title }], { rtl, lang, size: 4400, color: colors.paper, bold: true })],
    }),
    textBoxXml({
      x: MARGIN_X,
      y: Math.round(4.9 * EMU),
      w: CONTENT_W,
      h: Math.round(0.6 * EMU),
      name: "Subtitle",
      paragraphs: [paragraphXml([{ text: slide.subtitle || " " }], { rtl, lang, size: 1800, color: mix(colors.paper, colors.primary, 0.25) })],
    }),
  ];
  return slideShell(colors.primary, shapes);
}

function contentXml(slide, colors, { rtl, lang }) {
  shapeId = 1;
  const barX = rtl ? SLIDE_W - BAR_W : 0;
  const ruleW = Math.round(1.1 * EMU);
  const ruleX = rtl ? SLIDE_W - MARGIN_X - ruleW : MARGIN_X;
  const paragraphs = slide.paras.map((p, i) => {
    const spaceBefore = i === 0 ? 0 : p.style === "subheading" ? 1200 : p.style === "code" ? 0 : 600;
    const indent = Math.round((p.depth ?? 0) * 0.35 * EMU);
    const runs = p.prefix ? [{ text: p.prefix, bold: true }, ...p.runs] : p.runs;
    if (p.style === "code") {
      // Leading spaces become no-break spaces: HTML viewers (pptx-preview) collapse a run of
      // normal spaces, which flattened the indentation of nested code.
      const kept = runs.map((r, j) => (j === 0 ? { ...r, text: r.text.replace(/^ +/, (m) => " ".repeat(m.length)) } : r));
      return paragraphXml(kept, { rtl: false, lang: "en-US", size: 1400, color: mix(colors.text, colors.primary, 0.35), font: MONO, spaceBefore, align: "l" });
    }
    const common = { rtl: rtl && !p.ltr, lang, spaceBefore, indent };
    if (p.style === "subheading") return paragraphXml(runs, { ...common, size: 2000, color: colors.primary, bold: true });
    if (p.style === "quote") return paragraphXml(runs, { ...common, size: 1800, color: colors.muted });
    return paragraphXml(runs, { ...common, size: 1800, color: colors.text });
  });
  const shapes = [
    rectXml(barX, 0, BAR_W, SLIDE_H, colors.primary, "Bar"),
    textBoxXml({
      x: MARGIN_X,
      y: TITLE_Y,
      w: CONTENT_W,
      h: TITLE_H,
      title: true,
      anchor: "b",
      paragraphs: [paragraphXml([{ text: slide.title }], { rtl, lang, size: 3000, color: colors.primary, bold: true })],
    }),
    rectXml(ruleX, TITLE_Y + TITLE_H + Math.round(0.12 * EMU), ruleW, Math.round(0.05 * EMU), colors.accent, "Rule"),
    textBoxXml({ x: MARGIN_X, y: BODY_Y, w: CONTENT_W, h: BODY_H, name: "Body", paragraphs }),
  ];
  return slideShell(colors.background, shapes);
}

function themeXml(colors) {
  const fill = (v) => `<a:solidFill><a:srgbClr val="${v}"/></a:solidFill>`;
  return (
    XML_HEAD +
    `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="SANAD Studio"><a:themeElements>` +
    `<a:clrScheme name="SANAD Studio">` +
    `<a:dk1><a:srgbClr val="${colors.text}"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>` +
    `<a:dk2><a:srgbClr val="${colors.primary}"/></a:dk2><a:lt2><a:srgbClr val="${colors.background}"/></a:lt2>` +
    `<a:accent1><a:srgbClr val="${colors.primary}"/></a:accent1><a:accent2><a:srgbClr val="${colors.accent}"/></a:accent2>` +
    `<a:accent3><a:srgbClr val="5B8DB8"/></a:accent3><a:accent4><a:srgbClr val="C0504D"/></a:accent4>` +
    `<a:accent5><a:srgbClr val="8064A2"/></a:accent5><a:accent6><a:srgbClr val="4BACC6"/></a:accent6>` +
    `<a:hlink><a:srgbClr val="${colors.primary}"/></a:hlink><a:folHlink><a:srgbClr val="${colors.muted}"/></a:folHlink>` +
    `</a:clrScheme>` +
    `<a:fontScheme name="SANAD Studio">` +
    `<a:majorFont><a:latin typeface="${FONT}"/><a:ea typeface=""/><a:cs typeface="${FONT}"/></a:majorFont>` +
    `<a:minorFont><a:latin typeface="${FONT}"/><a:ea typeface=""/><a:cs typeface="${FONT}"/></a:minorFont>` +
    `</a:fontScheme>` +
    `<a:fmtScheme name="SANAD Studio">` +
    `<a:fillStyleLst>${fill(colors.primary)}${fill(colors.accent)}${fill(colors.background)}</a:fillStyleLst>` +
    `<a:lnStyleLst>` +
    [6350, 12700, 19050].map((w) => `<a:ln w="${w}"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>`).join("") +
    `</a:lnStyleLst>` +
    `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
    `<a:bgFillStyleLst>${fill(colors.background)}${fill(colors.background)}${fill(colors.primary)}</a:bgFillStyleLst>` +
    `</a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`
  );
}

const titlePh = (rtl) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>` +
  `<p:spPr><a:xfrm><a:off x="${MARGIN_X}" y="${TITLE_Y}"/><a:ext cx="${CONTENT_W}" cy="${TITLE_H}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
  `<p:txBody><a:bodyPr anchor="b"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="${rtl ? "r" : "l"}" rtl="${rtl ? 1 : 0}"/><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`;

const EMPTY_TREE =
  `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
  `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;

function levelStyle(tag, size, colorVal, rtl) {
  return (
    `<${tag}><a:lvl1pPr algn="${rtl ? "r" : "l"}" rtl="${rtl ? 1 : 0}"><a:defRPr sz="${size}">` +
    `<a:solidFill><a:srgbClr val="${colorVal}"/></a:solidFill><a:latin typeface="${FONT}"/><a:cs typeface="${FONT}"/>` +
    `</a:defRPr></a:lvl1pPr></${tag}>`
  );
}

function masterXml(colors, rtl) {
  return (
    XML_HEAD +
    `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${colors.background}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
    `<p:spTree>${EMPTY_TREE}${titlePh(rtl)}</p:spTree></p:cSld>` +
    `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
    `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>` +
    `<p:txStyles>${levelStyle("p:titleStyle", 3000, colors.primary, rtl)}${levelStyle("p:bodyStyle", 1800, colors.text, rtl)}${levelStyle("p:otherStyle", 1800, colors.text, rtl)}</p:txStyles>` +
    `</p:sldMaster>`
  );
}

function layoutXml(rtl) {
  return (
    XML_HEAD +
    `<p:sldLayout ${NS} type="titleOnly" preserve="1"><p:cSld name="Title Only"><p:spTree>${EMPTY_TREE}${titlePh(rtl)}</p:spTree></p:cSld>` +
    `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`
  );
}

/**
 * Builds the .pptx file of a lesson.
 * @param {Parameters<typeof deckModel>[0] & { brand?: object }} input
 * @returns {Promise<{ buffer: Buffer, slideCount: number }>}
 */
export async function buildLessonDeck(input) {
  const rtl = input.language === "ar";
  const lang = rtl ? "ar-SA" : "en-US";
  const colors = palette(input.brand);
  const slides = deckModel(input);
  const zip = new JSZip();
  const n = slides.length;

  zip.file(
    "[Content_Types].xml",
    XML_HEAD +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/ppt/presentation.xml" ContentType="${CT}.presentation.main+xml"/>` +
      `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}.slideMaster+xml"/>` +
      `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${CT}.slideLayout+xml"/>` +
      slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${CT}.slide+xml"/>`).join("") +
      `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>` +
      `<Override PartName="/ppt/presProps.xml" ContentType="${CT}.presProps+xml"/>` +
      `<Override PartName="/ppt/viewProps.xml" ContentType="${CT}.viewProps+xml"/>` +
      `<Override PartName="/ppt/tableStyles.xml" ContentType="${CT}.tableStyles+xml"/>` +
      `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
      `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
      `</Types>`,
  );
  zip.file(
    "_rels/.rels",
    rels([
      ["rId1", `${REL}/officeDocument`, "ppt/presentation.xml"],
      ["rId2", "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml"],
      ["rId3", `${REL}/extended-properties`, "docProps/app.xml"],
    ]),
  );
  zip.file(
    "docProps/core.xml",
    XML_HEAD +
      `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${xmlEscape(input.lessonTitle)}</dc:title><dc:creator>SANAD AI Studio</dc:creator><dc:language>${lang}</dc:language>` +
      `</cp:coreProperties>`,
  );
  zip.file(
    "docProps/app.xml",
    XML_HEAD +
      `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
      `<Application>SANAD AI Studio</Application><Slides>${n}</Slides><PresentationFormat>Widescreen</PresentationFormat></Properties>`,
  );

  zip.file(
    "ppt/presentation.xml",
    XML_HEAD +
      `<p:presentation ${NS} saveSubsetFonts="1"${rtl ? ' rtl="1"' : ""}>` +
      `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
      `<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("")}</p:sldIdLst>` +
      `<p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}"/><p:notesSz cx="6858000" cy="9144000"/>` +
      `<p:defaultTextStyle><a:defPPr><a:defRPr lang="${lang}"/></a:defPPr>` +
      `<a:lvl1pPr algn="${rtl ? "r" : "l"}" rtl="${rtl ? 1 : 0}"><a:defRPr sz="1800"><a:latin typeface="${FONT}"/><a:cs typeface="${FONT}"/></a:defRPr></a:lvl1pPr>` +
      `</p:defaultTextStyle></p:presentation>`,
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    rels([
      ["rId1", `${REL}/slideMaster`, "slideMasters/slideMaster1.xml"],
      ...slides.map((_, i) => [`rId${i + 2}`, `${REL}/slide`, `slides/slide${i + 1}.xml`]),
      [`rId${n + 2}`, `${REL}/presProps`, "presProps.xml"],
      [`rId${n + 3}`, `${REL}/viewProps`, "viewProps.xml"],
      [`rId${n + 4}`, `${REL}/theme`, "theme/theme1.xml"],
      [`rId${n + 5}`, `${REL}/tableStyles`, "tableStyles.xml"],
    ]),
  );
  zip.file("ppt/presProps.xml", XML_HEAD + `<p:presentationPr ${NS}/>`);
  zip.file(
    "ppt/viewProps.xml",
    XML_HEAD + `<p:viewPr ${NS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`,
  );
  zip.file(
    "ppt/tableStyles.xml",
    XML_HEAD + `<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
  );
  zip.file("ppt/theme/theme1.xml", themeXml(colors));
  zip.file("ppt/slideMasters/slideMaster1.xml", masterXml(colors, rtl));
  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    rels([
      ["rId1", `${REL}/slideLayout`, "../slideLayouts/slideLayout1.xml"],
      ["rId2", `${REL}/theme`, "../theme/theme1.xml"],
    ]),
  );
  zip.file("ppt/slideLayouts/slideLayout1.xml", layoutXml(rtl));
  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    rels([["rId1", `${REL}/slideMaster`, "../slideMasters/slideMaster1.xml"]]),
  );

  slides.forEach((slide, i) => {
    const xml = slide.kind === "cover" ? coverXml(slide, colors, { rtl, lang }) : contentXml(slide, colors, { rtl, lang });
    zip.file(`ppt/slides/slide${i + 1}.xml`, xml);
    zip.file(
      `ppt/slides/_rels/slide${i + 1}.xml.rels`,
      rels([["rId1", `${REL}/slideLayout`, "../slideLayouts/slideLayout1.xml"]]),
    );
  });

  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { buffer, slideCount: n };
}

export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

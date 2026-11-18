/**
 * A small, dependency-free Markdown reader for the lesson notes deck (src/lib/studio/publish/pptx.js).
 *
 * The lesson writer produces CommonMark-ish Markdown (headings, paragraphs, lists, code fences,
 * block quotes, GFM tables). The deck only needs its structure and its emphasis, not HTML, so
 * this turns it into plain blocks of styled runs. Anything it does not understand is kept as
 * text: no content is ever dropped. Pure and safe to unit-test.
 *
 * Block shapes:
 *   { type: "heading", level: 1-6, runs }
 *   { type: "paragraph", runs }
 *   { type: "bullet", depth, runs }            unordered list item
 *   { type: "number", depth, index, runs }     ordered list item (index as written, 1-based)
 *   { type: "quote", runs }
 *   { type: "code", language, lines: string[] }
 *   { type: "table", header: Run[][], rows: Run[][][] }
 *   { type: "rule" }
 * Run: { text: string, bold?: true, italic?: true, code?: true }
 */

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const FENCE = /^\s*(```+|~~~+)\s*([\w+#.-]*)\s*$/;
const BULLET = /^(\s*)[-*+]\s+(?:\[[ xX]\]\s+)?(.*)$/;
const NUMBER = /^(\s*)(\d{1,4})[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** Strips characters that are invalid in XML 1.0 and normalises line endings. */
export function cleanSource(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");
}

/**
 * Inline Markdown to styled runs: **bold**, __bold__, *italic*, _italic_, `code`,
 * [label](url) (keeps the label), ![alt](src) (keeps the alt), <br>, and HTML tags removed.
 * @param {string} text
 * @returns {{ text: string, bold?: true, italic?: true, code?: true }[]}
 */
export function parseInline(text) {
  let src = cleanSource(text)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!|>])/g, "$1")
    .replace(/\s+/g, " ");

  const runs = [];
  const push = (value, style) => {
    if (!value) return;
    const last = runs[runs.length - 1];
    if (
      last &&
      Boolean(last.bold) === Boolean(style.bold) &&
      Boolean(last.italic) === Boolean(style.italic) &&
      Boolean(last.code) === Boolean(style.code)
    ) {
      last.text += value;
      return;
    }
    const run = { text: value };
    if (style.bold) run.bold = true;
    if (style.italic) run.italic = true;
    if (style.code) run.code = true;
    runs.push(run);
  };

  // Code spans first (their content is literal), then bold, then italic.
  const TOKEN = /(`+)([^`]+?)\1|\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)\*|(?<![\p{L}\p{N}])_(?!\s)(.+?)_(?![\p{L}\p{N}])/gu;
  const walk = (segment, style) => {
    let last = 0;
    for (const m of segment.matchAll(TOKEN)) {
      push(segment.slice(last, m.index), style);
      if (m[2] !== undefined) push(m[2], { ...style, code: true });
      else if (m[3] !== undefined || m[4] !== undefined)
        walk(m[3] ?? m[4], { ...style, bold: true });
      else walk(m[5] ?? m[6], { ...style, italic: true });
      last = m.index + m[0].length;
    }
    push(segment.slice(last), style);
  };
  src = src.trim();
  walk(src, {});
  return runs;
}

/** Plain text of runs. */
export function runsText(runs) {
  return runs.map((r) => r.text).join("");
}

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map((c) => parseInline(c.replace(/\\\|/g, "|")));
}

const indentDepth = (spaces) => Math.min(3, Math.floor(spaces.replace(/\t/g, "  ").length / 2));

/**
 * Markdown to blocks.
 * @param {string} markdown
 */
export function parseMarkdown(markdown) {
  const lines = cleanSource(markdown).split("\n");
  const blocks = [];
  let paragraph = [];

  const flush = () => {
    if (!paragraph.length) return;
    const runs = parseInline(paragraph.join(" "));
    if (runs.length) blocks.push({ type: "paragraph", runs });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!line.trim()) {
      flush();
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const marker = fence[1];
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(marker)) {
        code.push(lines[i].replace(/\t/g, "  "));
        i++;
      }
      while (code.length && !code[code.length - 1].trim()) code.pop();
      if (code.length) blocks.push({ type: "code", language: fence[2] || "", lines: code });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const runs = parseInline(heading[2]);
      if (runs.length) blocks.push({ type: "heading", level: heading[1].length, runs });
      continue;
    }

    // Setext headings ("Title\n=====").
    if (paragraph.length === 1 && /^\s*(=+|-+)\s*$/.test(line) && !BULLET.test(line)) {
      const runs = parseInline(paragraph[0]);
      paragraph = [];
      if (runs.length) blocks.push({ type: "heading", level: line.trim()[0] === "=" ? 1 : 2, runs });
      continue;
    }

    if (RULE.test(line)) {
      flush();
      blocks.push({ type: "rule" });
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1])) {
      flush();
      const header = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      i--;
      blocks.push({ type: "table", header, rows });
      continue;
    }

    const quote = QUOTE.exec(line);
    if (quote) {
      flush();
      const parts = [quote[1]];
      while (i + 1 < lines.length && QUOTE.test(lines[i + 1])) {
        i++;
        parts.push(QUOTE.exec(lines[i])[1]);
      }
      const runs = parseInline(parts.join(" "));
      if (runs.length) blocks.push({ type: "quote", runs });
      continue;
    }

    const bullet = BULLET.exec(line);
    const number = bullet ? null : NUMBER.exec(line);
    if (bullet || number) {
      flush();
      const item = bullet
        ? { type: "bullet", depth: indentDepth(bullet[1]), parts: [bullet[2]] }
        : { type: "number", depth: indentDepth(number[1]), index: Number(number[2]), parts: [number[3]] };
      // Lazy continuation lines belong to the item.
      while (
        i + 1 < lines.length &&
        lines[i + 1].trim() &&
        !BULLET.test(lines[i + 1]) &&
        !NUMBER.test(lines[i + 1]) &&
        !HEADING.test(lines[i + 1]) &&
        !FENCE.test(lines[i + 1]) &&
        !QUOTE.test(lines[i + 1])
      ) {
        i++;
        item.parts.push(lines[i].trim());
      }
      const runs = parseInline(item.parts.join(" "));
      if (!runs.length) continue;
      const { parts, ...rest } = item;
      void parts;
      blocks.push({ ...rest, runs });
      continue;
    }

    paragraph.push(line.trim());
  }
  flush();
  return blocks;
}

/**
 * A small, safe Markdown parser for AI Studio lesson content. Browser-safe, no dependencies.
 *
 * It turns Markdown text into a plain tree (no HTML strings); <StudioMarkdown> renders that tree
 * with React elements, so model output can never inject markup: raw HTML in the source is kept
 * as literal text and React escapes it.
 *
 * Supported (the subset lesson content uses):
 *   blocks:  # headings, paragraphs, - / * / + and 1. lists (nested by indentation),
 *            ``` / ~~~ fenced code (with language), > blockquotes, GFM pipe tables, --- rules
 *   inline:  **bold** __bold__, *italic* _italic_, ~~strike~~, `code`, [links](url),
 *            ![images](url) (rendered as links), bare https:// links, hard breaks, \ escapes
 *
 * Node shapes:
 *   blocks: { type: "heading", level, children } | { type: "paragraph", children }
 *           | { type: "code", lang, value } | { type: "blockquote", children: blocks }
 *           | { type: "list", ordered, start, items: blocks[][] } | { type: "hr" }
 *           | { type: "table", align: ("left"|"center"|"right"|null)[], header: inline[][], rows: inline[][][] }
 *   inline: { type: "text", value } | { type: "code", value } | { type: "strong"|"em"|"del", children }
 *           | { type: "link", href, children } | { type: "br" }
 */

const MAX_DEPTH = 8;

// --- URLs -----------------------------------------------------------------------------------

/**
 * Only http(s), mailto and relative/anchor links survive; everything else (javascript:, data:,
 * vbscript:, file:...) returns null and the link renders as plain text.
 */
export function safeHref(raw) {
  // Strip whitespace and control characters (browsers ignore them inside schemes: "java\nscript:").
  const url = String(raw ?? "").replace(/[\u0000- \u007f-\u009f]/g, "");
  if (!url) return null;
  if (/^(https?:|mailto:)/i.test(url)) return url;
  if (/^(\/(?!\/)|#|\.{1,2}\/)/.test(url)) return url;
  // Scheme-less relative path such as "page.html" (no colon before the first slash/?/#).
  if (!/^[^/?#]*:/.test(url) && !url.startsWith("//")) return url;
  return null;
}

// --- Inline ---------------------------------------------------------------------------------

const PUNCT = /[!-/:-@[-`{-~]/;
const isSpace = (c) => c === undefined || /\s/.test(c);
const isWordChar = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

function pushText(nodes, value) {
  if (!value) return;
  const last = nodes[nodes.length - 1];
  if (last && last.type === "text") last.value += value;
  else nodes.push({ type: "text", value });
}

/** Index of the "]" closing the "[" at `open`, honoring nesting and escapes; -1 if none. */
function findBracket(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") i++;
    else if (c === "`") {
      const run = src.slice(i).match(/^`+/)[0];
      const end = src.indexOf(run, i + run.length);
      if (end >= 0) i = end + run.length - 1;
    } else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) return i;
  }
  return -1;
}

/** Parses "(url "title")" starting at `open` ("("). Returns { url, end } or null. */
function readLinkTarget(src, open) {
  if (src[open] !== "(") return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "\\") i++;
    else if (c === "\n") return null;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) {
      let inner = src.slice(open + 1, i).trim();
      inner = inner.replace(/\s+(["'])[^]*\1$/, ""); // drop an optional "title"
      if (inner.startsWith("<") && inner.endsWith(">")) inner = inner.slice(1, -1);
      return { url: inner.replace(/\\([!-/:-@[-`{-~])/g, "$1"), end: i };
    }
  }
  return null;
}

/**
 * Finds the closing delimiter run for an emphasis opener at `from`. The closer must not follow
 * whitespace; for "_" it must also not be followed by a letter/digit (so snake_case stays text).
 */
function findCloser(src, delim, from) {
  let i = from;
  while (i < src.length) {
    const at = src.indexOf(delim, i);
    if (at < 0) return -1;
    let escaped = false;
    for (let k = at - 1; k >= 0 && src[k] === "\\"; k--) escaped = !escaped;
    const before = src[at - 1];
    const after = src[at + delim.length];
    const single = delim.length === 1;
    const ok =
      !escaped &&
      at > from &&
      !isSpace(before) &&
      // a single "*" next to another "*" belongs to a "**" run
      !(single && (after === delim || before === delim)) &&
      !(delim[0] === "_" && isWordChar(after));
    if (ok) {
      // "***" closing "**": the inner "*" belongs to a nested em ("**a *b***").
      let end = at;
      if (!single) while (src[end + delim.length] === delim[0]) end++;
      return end;
    }
    i = at + 1;
  }
  return -1;
}

const AUTOLINK = /^https?:\/\/[^\s<>"'`]*[^\s<>"'`.,:;!?)\]}]/i;

/**
 * @param {string} src
 * @param {number} [depth]
 * @returns {Array<object>} inline nodes
 */
export function parseInline(src, depth = 0) {
  const s = String(src ?? "");
  const nodes = [];
  if (depth > MAX_DEPTH) {
    pushText(nodes, s);
    return nodes;
  }
  // Delimiters known to have no closer after some point: they never will further on either,
  // which keeps pathological input ("****...") linear instead of quadratic.
  const noCloser = new Set();
  let text = "";
  const flush = () => {
    pushText(nodes, text);
    text = "";
  };

  let i = 0;
  while (i < s.length) {
    const c = s[i];

    // Backslash escape or backslash hard break.
    if (c === "\\") {
      const next = s[i + 1];
      if (next === "\n") {
        flush();
        nodes.push({ type: "br" });
        i += 2;
        continue;
      }
      if (next !== undefined && PUNCT.test(next)) {
        text += next;
        i += 2;
        continue;
      }
      text += c;
      i++;
      continue;
    }

    // Line break: two+ trailing spaces = hard break, otherwise a soft break (a space).
    if (c === "\n") {
      if (/ {2,}$/.test(text)) {
        text = text.replace(/ +$/, "");
        flush();
        nodes.push({ type: "br" });
      } else {
        text = text.replace(/ +$/, "") + " ";
      }
      i++;
      while (s[i] === " ") i++;
      continue;
    }

    // Code span.
    if (c === "`") {
      const run = s.slice(i).match(/^`+/)[0];
      const key = "`" + run.length;
      const end = noCloser.has(key) ? -1 : s.indexOf(run, i + run.length);
      // the closing run must be exactly as long
      let close = end;
      while (close >= 0 && s[close + run.length] === "`") {
        let k = close + run.length;
        while (s[k] === "`") k++;
        close = s.indexOf(run, k);
      }
      if (close < 0) {
        noCloser.add(key);
        text += run;
        i += run.length;
        continue;
      }
      flush();
      let value = s.slice(i + run.length, close).replace(/\n/g, " ");
      if (/^ .*[^ ].* $/.test(value)) value = value.slice(1, -1);
      nodes.push({ type: "code", value });
      i = close + run.length;
      continue;
    }

    // Links and images.
    if (c === "[" || (c === "!" && s[i + 1] === "[")) {
      const open = c === "!" ? i + 1 : i;
      const close = noCloser.has("]") ? -1 : findBracket(s, open);
      if (close < 0 && s.indexOf("]", open) < 0) noCloser.add("]");
      const target = close >= 0 ? readLinkTarget(s, close + 1) : null;
      if (target) {
        flush();
        const label = s.slice(open + 1, close);
        const href = safeHref(target.url);
        const children = parseInline(label || target.url, depth + 1);
        if (href) nodes.push({ type: "link", href, children });
        else nodes.push(...children);
        i = target.end + 1;
        continue;
      }
      text += c;
      i++;
      continue;
    }

    // Bare URL.
    if ((c === "h" || c === "H") && !isWordChar(s[i - 1])) {
      const m = s.slice(i, i + 2048).match(AUTOLINK);
      if (m) {
        flush();
        nodes.push({ type: "link", href: m[0], children: [{ type: "text", value: m[0] }] });
        i += m[0].length;
        continue;
      }
    }

    // Emphasis: ** __ ~~ then * _.
    if (c === "*" || c === "_" || c === "~") {
      const double = s[i + 1] === c;
      const delim = double ? c + c : c;
      const type = c === "~" ? "del" : double ? "strong" : "em";
      const canOpen =
        (c !== "~" || double) &&
        !isSpace(s[i + delim.length]) &&
        !(c === "_" && isWordChar(s[i - 1]));
      if (canOpen && !noCloser.has(delim)) {
        const close = findCloser(s, delim, i + delim.length);
        if (close >= 0) {
          flush();
          nodes.push({ type, children: parseInline(s.slice(i + delim.length, close), depth + 1) });
          i = close + delim.length;
          continue;
        }
        noCloser.add(delim);
      }
      text += delim;
      i += delim.length;
      continue;
    }

    text += c;
    i++;
  }
  flush();
  return nodes;
}

// --- Blocks ---------------------------------------------------------------------------------

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?(.*)$/;
const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)])( {1,4}|\t|$)(.*)$/;
const TABLE_SEP = /^ {0,3}\|?(?:[ \t]*:?-+:?[ \t]*\|)*[ \t]*:?-+:?[ \t]*\|?[ \t]*$/;

const isBlank = (line) => /^\s*$/.test(line);

function splitRow(line) {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  const cells = [];
  let cell = "";
  let inCode = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i];
    if (c === "\\" && row[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (c === "`") {
      inCode = !inCode;
      cell += c;
    } else if (c === "|" && !inCode) {
      cells.push(cell.trim());
      cell = "";
    } else cell += c;
  }
  cells.push(cell.trim());
  return cells;
}

function isTableStart(lines, i) {
  const head = lines[i];
  const sep = lines[i + 1];
  if (sep === undefined || !head.includes("|") || !TABLE_SEP.test(sep)) return false;
  if (!sep.includes("|") && !head.trim().startsWith("|")) return false;
  return splitRow(sep).length === splitRow(head).length || splitRow(sep).length > 1;
}

function startsBlock(lines, i) {
  const line = lines[i];
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    HR.test(line) ||
    QUOTE.test(line) ||
    (LIST_ITEM.test(line) && !isBlank(line.replace(LIST_ITEM, "$4"))) ||
    isTableStart(lines, i)
  );
}

const indentOf = (line) => line.match(/^ */)[0].length;

function parseList(lines, start, depth) {
  const first = lines[start].match(LIST_ITEM);
  const baseIndent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const markerChar = ordered ? first[2].slice(-1) : first[2];
  const items = [];
  let i = start;

  while (i < lines.length) {
    const m = lines[i].match(LIST_ITEM);
    if (!m || m[1].length !== baseIndent) break;
    const isOrdered = /\d/.test(m[2]);
    if (isOrdered !== ordered || (isOrdered ? m[2].slice(-1) : m[2]) !== markerChar) break;

    const contentOffset = baseIndent + m[2].length + (m[3] === "\t" ? 1 : Math.max(1, m[3].length));
    const body = [m[4]];
    i++;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        // A blank line continues the item only if something indented follows.
        let j = i;
        while (j < lines.length && isBlank(lines[j])) j++;
        if (j < lines.length && indentOf(lines[j]) >= contentOffset) {
          for (; i < j; i++) body.push("");
          continue;
        }
        break;
      }
      const indent = indentOf(line);
      if (indent >= contentOffset) {
        body.push(line.slice(contentOffset));
        i++;
        continue;
      }
      const sub = line.match(LIST_ITEM);
      if (sub && sub[1].length > baseIndent) {
        // nested list indented less than the content offset: still a child of this item
        body.push(line.slice(Math.min(indent, baseIndent + 2)));
        i++;
        continue;
      }
      if (sub || startsBlock(lines, i)) break;
      body.push(line.trim()); // lazy paragraph continuation
      i++;
    }
    items.push(parseBlockLines(body, depth + 1));

    // Blank lines between items of the same list.
    let j = i;
    while (j < lines.length && isBlank(lines[j])) j++;
    const next = j < lines.length ? lines[j].match(LIST_ITEM) : null;
    if (next && next[1].length === baseIndent && /\d/.test(next[2]) === ordered) i = j;
    else break;
  }

  return {
    node: {
      type: "list",
      ordered,
      start: ordered ? Math.min(Number.parseInt(first[2], 10) || 1, 1e6) : 1,
      items,
    },
    next: i,
  };
}

function parseBlockLines(lines, depth) {
  const blocks = [];
  if (depth > MAX_DEPTH) {
    const value = lines.join("\n").trim();
    if (value) blocks.push({ type: "paragraph", children: [{ type: "text", value }] });
    return blocks;
  }
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i++;
      continue;
    }

    const fence = line.match(FENCE);
    if (fence) {
      const marker = fence[1];
      const indent = indentOf(line);
      const body = [];
      i++;
      while (i < lines.length) {
        const close = lines[i].match(/^ {0,3}(`{3,}|~{3,})\s*$/);
        if (close && close[1][0] === marker[0] && close[1].length >= marker.length) {
          i++;
          break;
        }
        body.push(lines[i].replace(new RegExp(`^ {0,${indent}}`), ""));
        i++;
      }
      blocks.push({ type: "code", lang: fence[2].toLowerCase().slice(0, 30), value: body.join("\n") });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length,
        children: parseInline(heading[2] ?? "", depth),
      });
      i++;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const body = [];
      while (i < lines.length && !isBlank(lines[i])) {
        const q = lines[i].match(QUOTE);
        if (q) body.push(q[1]);
        else if (startsBlock(lines, i)) break;
        else body.push(lines[i]); // lazy continuation
        i++;
      }
      blocks.push({ type: "blockquote", children: parseBlockLines(body, depth + 1) });
      continue;
    }

    if (LIST_ITEM.test(line)) {
      const { node, next } = parseList(lines, i, depth);
      blocks.push(node);
      i = next;
      continue;
    }

    if (isTableStart(lines, i)) {
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]).map((cell) => {
        const left = cell.startsWith(":");
        const right = cell.endsWith(":");
        return left && right ? "center" : right ? "right" : left ? "left" : null;
      });
      const width = header.length;
      const rows = [];
      i += 2;
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes("|")) {
        const cells = splitRow(lines[i]).slice(0, width);
        while (cells.length < width) cells.push("");
        rows.push(cells.map((cell) => parseInline(cell, depth)));
        i++;
      }
      blocks.push({
        type: "table",
        align: Array.from({ length: width }, (_, k) => align[k] ?? null),
        header: header.map((cell) => parseInline(cell, depth)),
        rows,
      });
      continue;
    }

    // Paragraph: until a blank line or the start of another block.
    const body = [line.replace(/^\s+/, "")];
    i++;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) {
      body.push(lines[i].replace(/^\s+/, ""));
      i++;
    }
    blocks.push({ type: "paragraph", children: parseInline(body.join("\n").replace(/\s+$/, ""), depth) });
  }
  return blocks;
}

/**
 * @param {string} source Markdown text
 * @returns {Array<object>} block nodes
 */
export function parseMarkdown(source) {
  const lines = String(source ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/^\t+/gm, (tabs) => "    ".repeat(tabs.length))
    .split("\n");
  return parseBlockLines(lines, 0);
}

/** Plain text of inline nodes (for ids, aria labels, word counts). */
export function inlineText(nodes) {
  return (nodes ?? [])
    .map((n) => (n.type === "text" || n.type === "code" ? n.value : n.type === "br" ? " " : inlineText(n.children)))
    .join("");
}

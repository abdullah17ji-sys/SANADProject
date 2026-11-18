/**
 * Tiny, language-agnostic syntax tinter (pure). Good enough for short teaching snippets in the
 * usual languages (JS/TS, Python, SQL, Java/C-like, shell, HTML/CSS/JSON). It is line based and
 * tracks only block comments across lines.
 */

const KEYWORDS = new Set(
  (
    "abstract and as async await break case catch class const continue def default del delete do elif else " +
    "enum export extends false final finally fn for from func function go if implements import in instanceof " +
    "interface is lambda let match mut new nil none not null or package pass private protected pub public " +
    "raise return self static struct super switch this throw throws true try type typeof undefined use var " +
    "void while with yield print echo then fi done esac local"
  ).split(" "),
);

const SQL_KEYWORDS = new Set(
  (
    "select insert update delete into values from where join left right inner outer on group by order having " +
    "limit offset create table alter drop index primary key foreign references distinct union all and or not " +
    "null is in as case when then else end count sum avg min max set like between exists asc desc"
  ).split(" "),
);

const HASH_COMMENT_LANGS = new Set([
  "python",
  "py",
  "bash",
  "sh",
  "shell",
  "zsh",
  "ruby",
  "rb",
  "yaml",
  "yml",
  "r",
  "toml",
  "dockerfile",
  "perl",
  "powershell",
  "ps1",
]);
const DASH_COMMENT_LANGS = new Set([
  "sql",
  "mysql",
  "postgresql",
  "lua",
  "haskell",
  "hs",
]);

const TOKEN =
  /("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b|\b0x[0-9a-f]+\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\sA-Za-z_$\d"'`]+)/giu;

/**
 * Split one line into tinted tokens.
 * @returns {{ tokens: {text:string, kind:string}[], inBlockComment: boolean }}
 *   kinds: keyword | string | number | comment | function | type | punct | plain
 */
export function tokenizeLine(line, language = "text", inBlockComment = false) {
  const lang = String(language || "text").toLowerCase();
  const tokens = [];
  let rest = String(line ?? "");
  let block = inBlockComment;

  if (lang === "text" || lang === "plaintext" || lang === "txt") {
    return {
      tokens: rest ? [{ text: rest, kind: "plain" }] : [],
      inBlockComment: false,
    };
  }

  if (block) {
    const close = rest.indexOf("*/");
    if (close < 0)
      return {
        tokens: [{ text: rest, kind: "comment" }],
        inBlockComment: true,
      };
    tokens.push({ text: rest.slice(0, close + 2), kind: "comment" });
    rest = rest.slice(close + 2);
    block = false;
  }

  // Find where a line comment starts (outside strings).
  const commentStarts = ["//"];
  if (HASH_COMMENT_LANGS.has(lang)) commentStarts.push("#");
  if (DASH_COMMENT_LANGS.has(lang)) commentStarts.push("--");

  TOKEN.lastIndex = 0;
  let consumed = 0;
  let m;
  const body = rest;
  while ((m = TOKEN.exec(body)) !== null) {
    const [text, str, num, ident, space, punct] = m;
    if (punct) {
      const blockAt = punct.indexOf("/*");
      const lineAt = commentStarts
        .map((c) => punct.indexOf(c))
        .filter((i) => i >= 0)
        .sort((a, b) => a - b)[0];
      const at = [blockAt >= 0 ? blockAt : Infinity, lineAt ?? Infinity];
      const first = Math.min(...at);
      if (first !== Infinity) {
        if (first > 0)
          tokens.push({ text: punct.slice(0, first), kind: "punct" });
        const startIdx = m.index + first;
        if (first === blockAt) {
          const close = body.indexOf("*/", startIdx + 2);
          if (close < 0) {
            tokens.push({ text: body.slice(startIdx), kind: "comment" });
            return { tokens, inBlockComment: true };
          }
          tokens.push({
            text: body.slice(startIdx, close + 2),
            kind: "comment",
          });
          TOKEN.lastIndex = close + 2;
          consumed = close + 2;
          continue;
        }
        tokens.push({ text: body.slice(startIdx), kind: "comment" });
        return { tokens, inBlockComment: false };
      }
      tokens.push({ text, kind: "punct" });
    } else if (str) {
      tokens.push({ text, kind: "string" });
    } else if (num) {
      tokens.push({ text, kind: "number" });
    } else if (ident) {
      const lower = ident.toLowerCase();
      const after = body.slice(m.index + ident.length);
      let kind = "plain";
      const isKeyword =
        lang === "sql" || lang === "mysql" || lang === "postgresql"
          ? SQL_KEYWORDS.has(lower)
          : KEYWORDS.has(ident);
      if (isKeyword) kind = "keyword";
      else if (/^\s*\(/.test(after)) kind = "function";
      else if (/^[A-Z][a-z0-9]/.test(ident)) kind = "type";
      tokens.push({ text, kind });
    } else if (space) {
      tokens.push({ text, kind: "plain" });
    }
    consumed = TOKEN.lastIndex;
  }
  if (consumed < body.length)
    tokens.push({ text: body.slice(consumed), kind: "plain" });
  return { tokens, inBlockComment: block };
}

/** Tokenize a whole snippet; returns one token list per line. Tabs become two spaces. */
export function tokenizeCode(source, language) {
  const lines = String(source ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "  ")
    .split("\n");
  // Drop trailing blank lines.
  while (lines.length > 1 && lines[lines.length - 1].trim() === "") lines.pop();
  let block = false;
  return lines.map((line) => {
    const result = tokenizeLine(line, language, block);
    block = result.inBlockComment;
    return result.tokens;
  });
}

/** Font size for a code block of `lines` x `longest` chars inside a box (monospace ~0.6em). */
export function codeFontSize(
  lineCount,
  longest,
  { maxWidth, maxHeight, maxSize = 34, minSize = 16, lineHeight = 1.5 },
) {
  const byHeight = maxHeight / (Math.max(1, lineCount) * lineHeight);
  const byWidth = maxWidth / (Math.max(1, longest) * 0.6);
  return Math.max(
    minSize,
    Math.min(maxSize, Math.floor(Math.min(byHeight, byWidth))),
  );
}

/** The first `visibleChars` characters of a token line, keeping token kinds (typewriter). */
export function sliceTokens(tokens, visibleChars) {
  const out = [];
  let left = Math.max(0, visibleChars);
  for (const t of tokens) {
    if (left <= 0) break;
    out.push(left >= t.text.length ? t : { ...t, text: t.text.slice(0, left) });
    left -= t.text.length;
  }
  return out;
}

/** Character offset at which each line starts (newline counted), for typewriter reveals. */
export function lineOffsets(lines) {
  const offsets = [];
  let total = 0;
  for (const tokens of lines) {
    offsets.push(total);
    total += tokens.reduce((n, t) => n + t.text.length, 0) + 1;
  }
  return { offsets, total };
}

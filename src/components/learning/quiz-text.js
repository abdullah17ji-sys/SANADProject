import { Fragment } from "react";

/**
 * Quiz text (question, option, explanation) with code: ```lang fenced blocks become a code box
 * (always left-to-right, monospace, light syntax colours), `inline code` and **bold** are styled,
 * and line breaks are kept. Everything is rendered as React text: no HTML from the quiz is ever
 * injected. Used by the student quiz and the Studio "preview as student".
 */

const FENCE = /```([\w+#.-]*)[^\S\n]*\n?([\s\S]*?)(?:```|$)/g;
const INLINE = /`([^`\n]+)`|\*\*([^*\n]+)\*\*/g;

/** Splits text into [{ type: "text", value } | { type: "code", lang, value }]. Pure. */
export function splitQuizText(text) {
  const source = String(text ?? "");
  const parts = [];
  let last = 0;
  for (const m of source.matchAll(FENCE)) {
    if (m.index > last)
      parts.push({ type: "text", value: source.slice(last, m.index) });
    parts.push({
      type: "code",
      lang: m[1].toLowerCase(),
      value: m[2].replace(/\s+$/, ""),
    });
    last = m.index + m[0].length;
  }
  if (last < source.length)
    parts.push({ type: "text", value: source.slice(last) });
  return parts
    .map((p) =>
      p.type === "text"
        ? { ...p, value: p.value.replace(/^\n+|\n+$/g, "") }
        : p,
    )
    .filter((p) => p.value.trim());
}

/** The text without code fences (for aria labels and one-line summaries). Pure. */
export function quizPlainText(text) {
  return splitQuizText(text)
    .map((p) =>
      p.type === "code"
        ? p.value
        : p.value.replace(INLINE, (_, code, bold) => code ?? bold),
    )
    .join("\n");
}

// --- syntax colours (C-family / Java / JS / Python / SQL keywords; good enough for quizzes) ---

const KEYWORDS = new Set(
  (
    "abstract assert async await boolean break byte case catch char class const continue def default do " +
    "double elif else enum except export extends final finally float for from function if implements import " +
    "in instanceof int interface lambda let long native new not or and package pass private protected public " +
    "raise return short static super switch synchronized this throw throws transient try var void volatile " +
    "while with yield select insert update delete where join on group by order having into values create table " +
    "true false null None True False undefined"
  ).split(" "),
);

const TOKEN =
  /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(@[A-Za-z_]\w*)|(\b\d[\d_.]*[fFdDlL]?\b)|([A-Za-z_$][\w$]*)/g;

/** Code -> [{ kind: "plain" | "comment" | "string" | "annotation" | "number" | "keyword" | "type", text }]. Pure. */
export function highlightCode(code, lang = "") {
  const hashComments = [
    "python",
    "py",
    "bash",
    "sh",
    "ruby",
    "rb",
    "yaml",
    "yml",
  ].includes(lang);
  const out = [];
  let last = 0;
  for (const m of String(code).matchAll(TOKEN)) {
    const [text, comment, string, annotation, number, word] = m;
    // "#" starts a comment only in hash-comment languages (it's e.g. a preprocessor/CSS id elsewhere).
    if (comment && comment.startsWith("#") && !hashComments) continue;
    if (m.index > last)
      out.push({ kind: "plain", text: code.slice(last, m.index) });
    const kind = comment
      ? "comment"
      : string
        ? "string"
        : annotation
          ? "annotation"
          : number
            ? "number"
            : KEYWORDS.has(word)
              ? "keyword"
              : /^[A-Z]/.test(word)
                ? "type"
                : "plain";
    out.push({ kind, text });
    last = m.index + text.length;
  }
  if (last < code.length) out.push({ kind: "plain", text: code.slice(last) });
  return out;
}

const TOKEN_CLASS = {
  comment: "text-ink-muted italic",
  string: "text-green-700 dark:text-green-400",
  annotation: "text-warm-700",
  number: "text-warm-700",
  keyword: "font-semibold text-primary",
  type: "text-sky-700 dark:text-sky-400",
  plain: "",
};

function CodeBlock({ lang, value }) {
  return (
    <span className="my-3 block overflow-hidden rounded-xl border border-border bg-paper-sunken text-start">
      {lang ? (
        <span
          dir="ltr"
          className="block border-b border-border px-4 py-1 text-start font-mono text-[11px] tracking-wide text-ink-muted uppercase"
        >
          {lang}
        </span>
      ) : null}
      <pre
        dir="ltr"
        className="overflow-x-auto px-4 py-3 text-start font-mono text-[13px] leading-6 font-normal text-ink"
      >
        <code className="font-mono">
          {highlightCode(value, lang).map((tok, i) =>
            tok.kind === "plain" ? (
              <Fragment key={i}>{tok.text}</Fragment>
            ) : (
              <span key={i} className={TOKEN_CLASS[tok.kind]}>
                {tok.text}
              </span>
            ),
          )}
        </code>
      </pre>
    </span>
  );
}

function Inline({ text }) {
  const out = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last)
      out.push(<Fragment key={i++}>{text.slice(last, m.index)}</Fragment>);
    out.push(
      m[1] !== undefined ? (
        <code
          key={i++}
          dir="ltr"
          className="rounded-md bg-paper-sunken px-1.5 py-0.5 font-mono text-[0.9em] text-ink [unicode-bidi:isolate]"
        >
          {m[1]}
        </code>
      ) : (
        <strong key={i++} className="font-semibold">
          {m[2]}
        </strong>
      ),
    );
    last = m.index + m[0].length;
  }
  if (last < text.length)
    out.push(<Fragment key={i++}>{text.slice(last)}</Fragment>);
  return out;
}

/**
 * @param {{ text: string, className?: string, as?: "div" | "span" }} props  `as="span"` for
 *   places that only allow inline content (inside a <label> or <button>); code blocks still show
 *   as blocks.
 */
export function QuizText({ text, className = "", as = "div", ...rest }) {
  const Tag = as;
  return (
    <Tag dir="auto" className={className} {...rest}>
      {splitQuizText(text).map((part, i) =>
        part.type === "code" ? (
          <CodeBlock key={i} lang={part.lang} value={part.value} />
        ) : (
          <span key={i} className="whitespace-pre-line">
            <Inline text={part.value} />
          </span>
        ),
      )}
    </Tag>
  );
}

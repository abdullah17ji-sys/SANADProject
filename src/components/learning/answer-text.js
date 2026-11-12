"use client";

import { toBlocks } from "@/components/learning/answer-blocks";

/**
 * Renders a model answer safely (no HTML injection): paragraphs, "-" / "1." lists, **bold**,
 * and [n] citation marks as small numbered buttons. Unknown markdown stays plain text.
 */

const CITE = /\[(\d+)\]/g;
// **bold** or `code`.
const BOLD = /\*\*([^*]+)\*\*|`([^`\n]+)`/g;

function inline(text, keyPrefix, { onCite, citedSet, citeLabel }) {
  const out = [];
  let last = 0;
  let i = 0;
  // Split on citations first, then bold inside each plain piece.
  for (const match of text.matchAll(CITE)) {
    if (match.index > last)
      out.push(...bold(text.slice(last, match.index), `${keyPrefix}-t${i}`));
    const n = Number(match[1]);
    out.push(
      citedSet.has(n) ? (
        <button
          key={`${keyPrefix}-c${i}`}
          type="button"
          onClick={() => onCite?.(n)}
          className="mx-0.5 inline-flex h-[1.15rem] min-w-[1.15rem] -translate-y-px items-center justify-center rounded-md bg-primary/10 px-1 align-middle text-[11px] font-semibold text-primary tabular-nums hover:bg-primary/20"
          aria-label={citeLabel ? citeLabel(n) : String(n)}
        >
          {n}
        </button>
      ) : (
        <span
          key={`${keyPrefix}-c${i}`}
          className="mx-0.5 inline-flex h-[1.15rem] min-w-[1.15rem] items-center justify-center rounded-md bg-paper-sunken px-1 align-middle text-[11px] text-ink-muted tabular-nums"
        >
          {n}
        </span>
      ),
    );
    last = match.index + match[0].length;
    i++;
  }
  if (last < text.length)
    out.push(...bold(text.slice(last), `${keyPrefix}-end`));
  return out;
}

function bold(text, keyPrefix) {
  const out = [];
  let last = 0;
  let i = 0;
  for (const match of text.matchAll(BOLD)) {
    if (match.index > last) out.push(text.slice(last, match.index));
    out.push(
      match[1] != null ? (
        <strong key={`${keyPrefix}-b${i++}`} className="font-semibold text-ink">
          {match[1]}
        </strong>
      ) : (
        <code
          key={`${keyPrefix}-b${i++}`}
          dir="ltr"
          className="rounded bg-paper-sunken px-1 py-0.5 font-mono text-[13px] text-ink"
        >
          {match[2]}
        </code>
      ),
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function AnswerText({ text, citations = [], onCite, citeLabel }) {
  const ctx = {
    onCite,
    citeLabel,
    citedSet: new Set(citations.map((c) => c.index)),
  };

  return (
    <div className="space-y-3 text-[15px] leading-7 text-ink-soft">
      {toBlocks(text).map((block, bi) => {
        if (block.type === "list") {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List
              key={bi}
              className={
                block.ordered
                  ? "list-decimal space-y-1 ps-5"
                  : "list-disc space-y-1 ps-5"
              }
            >
              {block.items.map((item, li) => (
                <li key={li} dir="auto">
                  {inline(item, `${bi}-${li}`, ctx)}
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={bi} dir="auto" className="whitespace-pre-line">
            {inline(block.text, `${bi}`, ctx)}
          </p>
        );
      })}
    </div>
  );
}

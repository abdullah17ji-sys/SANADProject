import { createElement as h } from "react";
import { parseMarkdown } from "@/lib/studio/lessons/markdown";

/**
 * Safe Markdown renderer for AI Studio (lesson bodies, examples, activities...).
 *
 * The source is parsed into a plain tree (src/lib/studio/lessons/markdown.js) and rendered with
 * React elements only — no dangerouslySetInnerHTML — so model output cannot inject HTML or
 * scripts; links are restricted to http(s)/mailto/relative URLs.
 *
 * No hooks and no "use client": works in Server and Client Components alike. Written with
 * createElement (not JSX) so it can be unit-tested and reused outside the Next.js compiler.
 *
 * @param {{
 *   source: string,
 *   className?: string,
 *   headingOffset?: number,   // "#" renders as h(1 + offset); default 1 (the page owns h1)
 *   compact?: boolean,        // tighter spacing for side panels and cards
 *   dir?: "auto" | "rtl" | "ltr",
 * }} props
 */
export function StudioMarkdown({ source, className = "", headingOffset = 1, compact = false, dir = "auto" }) {
  const ctx = { headingOffset, compact };
  return h(
    "div",
    {
      dir,
      className: cls(
        "min-w-0 break-words text-ink",
        compact ? "space-y-2 text-sm leading-relaxed" : "space-y-4 text-[15px] leading-7",
        className,
      ),
    },
    renderBlocks(parseMarkdown(source), ctx),
  );
}

const cls = (...parts) => parts.filter(Boolean).join(" ");

const HEADING_STYLES = {
  1: "font-display text-3xl leading-tight tracking-tight text-ink mt-8 first:mt-0",
  2: "font-display text-2xl leading-snug tracking-tight text-ink mt-8 first:mt-0",
  3: "text-lg font-semibold text-ink mt-6 first:mt-0",
  4: "text-base font-semibold text-ink mt-5 first:mt-0",
  5: "text-sm font-semibold text-ink mt-4 first:mt-0",
  6: "text-sm font-semibold text-ink-soft mt-4 first:mt-0",
};

const COMPACT_HEADING = "text-sm font-semibold text-ink mt-3 first:mt-0";

// Markdown's ":--" / "--:" mean the reading start/end, so they follow the text direction.
const ALIGN = { left: "text-start", center: "text-center", right: "text-end" };

function renderBlocks(blocks, ctx, inList = false) {
  return blocks.map((block, i) => renderBlock(block, i, ctx, inList));
}

function renderBlock(block, key, ctx, inList) {
  switch (block.type) {
    case "heading":
      return h(
        `h${Math.min(6, block.level + ctx.headingOffset)}`,
        { key, className: ctx.compact ? COMPACT_HEADING : HEADING_STYLES[block.level] },
        renderInline(block.children),
      );
    case "paragraph":
      return h("p", { key, className: inList ? "my-1" : undefined }, renderInline(block.children));
    case "code":
      return h(
        "div",
        { key, className: "overflow-hidden rounded-2xl border border-border bg-paper-sunken" },
        block.lang
          ? h(
              "div",
              {
                dir: "ltr",
                className:
                  "border-b border-border px-4 py-1.5 font-mono text-[11px] tracking-wide text-ink-muted uppercase",
              },
              block.lang,
            )
          : null,
        h(
          "pre",
          { dir: "ltr", className: "overflow-x-auto p-4 text-start text-[13px] leading-6" },
          h("code", { className: "font-mono text-ink" }, block.value),
        ),
      );
    case "blockquote":
      return h(
        "blockquote",
        {
          key,
          className:
            "space-y-2 rounded-e-2xl border-s-4 border-warm-400 bg-warm-50 px-4 py-3 text-ink-soft",
        },
        renderBlocks(block.children, ctx),
      );
    case "list":
      return h(
        block.ordered ? "ol" : "ul",
        {
          key,
          start: block.ordered && block.start !== 1 ? block.start : undefined,
          className: cls("space-y-1 ps-6 marker:text-ink-muted", block.ordered ? "list-decimal" : "list-disc"),
        },
        block.items.map((item, i) => h("li", { key: i, className: "ps-1" }, renderBlocks(item, ctx, true))),
      );
    case "table":
      return h(
        "div",
        { key, className: "overflow-x-auto rounded-2xl border border-border" },
        h(
          "table",
          { className: "w-full border-collapse text-sm" },
          h(
            "thead",
            { className: "bg-paper-sunken" },
            h(
              "tr",
              null,
              block.header.map((cell, i) =>
                h(
                  "th",
                  {
                    key: i,
                    scope: "col",
                    className: cls(
                      "border-b border-border px-3 py-2 font-semibold text-ink",
                      ALIGN[block.align[i]] ?? "text-start",
                    ),
                  },
                  renderInline(cell),
                ),
              ),
            ),
          ),
          h(
            "tbody",
            null,
            block.rows.map((row, r) =>
              h(
                "tr",
                { key: r, className: "border-b border-border last:border-b-0" },
                row.map((cell, i) =>
                  h(
                    "td",
                    {
                      key: i,
                      className: cls("px-3 py-2 align-top text-ink-soft", ALIGN[block.align[i]] ?? "text-start"),
                    },
                    renderInline(cell),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    case "hr":
      return h("hr", { key, className: "my-6 border-border" });
    default:
      return null;
  }
}

function renderInline(nodes, inLink = false) {
  return (nodes ?? []).map((node, key) => {
    switch (node.type) {
      case "text":
        return node.value;
      case "code":
        return h(
          "code",
          {
            key,
            dir: "ltr",
            className: "rounded-md bg-paper-sunken px-1.5 py-0.5 font-mono text-[0.88em] text-ink",
          },
          node.value,
        );
      case "strong":
        return h("strong", { key, className: "font-semibold text-ink" }, renderInline(node.children, inLink));
      case "em":
        return h("em", { key }, renderInline(node.children, inLink));
      case "del":
        return h("del", { key, className: "text-ink-muted" }, renderInline(node.children, inLink));
      case "br":
        return h("br", { key });
      case "link": {
        // Never nest anchors.
        if (inLink) return h("span", { key }, renderInline(node.children, true));
        const external = /^(https?:)?\/\//i.test(node.href);
        return h(
          "a",
          {
            key,
            href: node.href,
            className:
              "font-medium text-primary underline decoration-primary/30 underline-offset-2 hover:decoration-primary",
            ...(external && { target: "_blank", rel: "noopener noreferrer nofollow" }),
          },
          renderInline(node.children, true),
        );
      }
      default:
        return null;
    }
  });
}

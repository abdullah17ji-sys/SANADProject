import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { inlineText, parseInline, parseMarkdown, safeHref } from "@/lib/studio/lessons/markdown";
import { StudioMarkdown } from "@/components/studio/lessons/markdown";

const html = (source, props = {}) => renderToStaticMarkup(createElement(StudioMarkdown, { source, ...props }));

describe("parseInline", () => {
  it("parses bold, italic, strike and code", () => {
    expect(parseInline("a **b** *c* ~~d~~ `e`")).toEqual([
      { type: "text", value: "a " },
      { type: "strong", children: [{ type: "text", value: "b" }] },
      { type: "text", value: " " },
      { type: "em", children: [{ type: "text", value: "c" }] },
      { type: "text", value: " " },
      { type: "del", children: [{ type: "text", value: "d" }] },
      { type: "text", value: " " },
      { type: "code", value: "e" },
    ]);
  });

  it("nests emphasis inside strong", () => {
    const [strong] = parseInline("**bold *and italic***");
    expect(strong.type).toBe("strong");
    expect(strong.children[1]).toEqual({ type: "em", children: [{ type: "text", value: "and italic" }] });
  });

  it("leaves snake_case and lone asterisks as text", () => {
    expect(inlineText(parseInline("my_var_name and 2 * 3 = 6"))).toBe("my_var_name and 2 * 3 = 6");
    expect(parseInline("my_var_name")).toEqual([{ type: "text", value: "my_var_name" }]);
  });

  it("does not parse markup inside code spans", () => {
    expect(parseInline("`**x** <b>`")).toEqual([{ type: "code", value: "**x** <b>" }]);
  });

  it("handles escapes", () => {
    expect(parseInline("\\*not em\\*")).toEqual([{ type: "text", value: "*not em*" }]);
  });

  it("parses links and bare URLs", () => {
    expect(parseInline("[docs](https://example.com/a_(b)) and https://x.org/y.")).toEqual([
      { type: "link", href: "https://example.com/a_(b)", children: [{ type: "text", value: "docs" }] },
      { type: "text", value: " and " },
      { type: "link", href: "https://x.org/y", children: [{ type: "text", value: "https://x.org/y" }] },
      { type: "text", value: "." },
    ]);
  });

  it("drops unsafe link targets but keeps the label", () => {
    expect(parseInline("[click](javascript:alert(1))")).toEqual([{ type: "text", value: "click" }]);
    expect(parseInline("[x](java\nscript:alert(1))")[0].type).toBe("text");
  });

  it("turns two trailing spaces into a hard break and other newlines into spaces", () => {
    expect(parseInline("a  \nb\nc")).toEqual([
      { type: "text", value: "a" },
      { type: "br" },
      { type: "text", value: "b c" },
    ]);
  });

  it("stays fast on pathological input", () => {
    const start = Date.now();
    parseInline("*".repeat(20000) + "_".repeat(20000) + "[".repeat(5000) + "`".repeat(5000));
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

describe("safeHref", () => {
  it.each([
    ["https://a.com", "https://a.com"],
    ["http://a.com", "http://a.com"],
    ["mailto:x@y.z", "mailto:x@y.z"],
    ["/path", "/path"],
    ["#anchor", "#anchor"],
    ["./rel", "./rel"],
    ["page.html", "page.html"],
  ])("allows %s", (input, out) => expect(safeHref(input)).toBe(out));

  it.each(["javascript:alert(1)", "JAVASCRIPT:x", " javascript:x", "data:text/html,x", "vbscript:x", "//evil.com", "file:///etc"])(
    "rejects %s",
    (input) => expect(safeHref(input)).toBeNull(),
  );
});

describe("parseMarkdown", () => {
  it("parses headings, paragraphs and rules", () => {
    const blocks = parseMarkdown("## Title ##\n\nSome text\ncontinued.\n\n---\n\n#nope");
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "hr", "paragraph"]);
    expect(blocks[0]).toMatchObject({ level: 2, children: [{ type: "text", value: "Title" }] });
    expect(inlineText(blocks[1].children)).toBe("Some text continued.");
  });

  it("parses fenced code verbatim with its language", () => {
    const [code] = parseMarkdown("```Python\nprint('<b>')\n\n  x = 1\n```\nafter");
    expect(code).toEqual({ type: "code", lang: "python", value: "print('<b>')\n\n  x = 1" });
  });

  it("keeps an unterminated fence until the end", () => {
    expect(parseMarkdown("~~~\na\nb")).toEqual([{ type: "code", lang: "", value: "a\nb" }]);
  });

  it("parses nested and ordered lists", () => {
    const [list] = parseMarkdown("3. one\n4. two\n   - a\n   - b\n5. three");
    expect(list).toMatchObject({ type: "list", ordered: true, start: 3 });
    expect(list.items).toHaveLength(3);
    const nested = list.items[1][1];
    expect(nested).toMatchObject({ type: "list", ordered: false });
    expect(nested.items).toHaveLength(2);
  });

  it("keeps loose list items in one list", () => {
    const blocks = parseMarkdown("- a\n\n- b\n\n  more b\n\nafter");
    expect(blocks).toHaveLength(2);
    expect(blocks[0].items).toHaveLength(2);
    expect(blocks[0].items[1]).toHaveLength(2);
    expect(blocks[1].type).toBe("paragraph");
  });

  it("parses GFM tables with alignment and escaped pipes", () => {
    const [table] = parseMarkdown("| Name | Value |\n|:-----|------:|\n| a \\| b | `x|y` |\n| only |");
    expect(table.type).toBe("table");
    expect(table.align).toEqual(["left", "right"]);
    expect(inlineText(table.rows[0][0])).toBe("a | b");
    expect(table.rows[0][1]).toEqual([{ type: "code", value: "x|y" }]);
    expect(table.rows[1]).toHaveLength(2);
  });

  it("parses blockquotes with nested blocks", () => {
    const [quote] = parseMarkdown("> **Tip:** use it\n> - one\n> - two");
    expect(quote.type).toBe("blockquote");
    expect(quote.children.map((b) => b.type)).toEqual(["paragraph", "list"]);
  });

  it("handles Arabic text", () => {
    const [h, p] = parseMarkdown("## مقدمة\n\nهذا **مهم** جدًا.");
    expect(inlineText(h.children)).toBe("مقدمة");
    expect(p.children[1]).toEqual({ type: "strong", children: [{ type: "text", value: "مهم" }] });
  });

  it("survives deep nesting", () => {
    expect(() => parseMarkdown(">".repeat(500) + " x")).not.toThrow();
    expect(() => parseMarkdown(Array.from({ length: 50 }, (_, i) => `${" ".repeat(i * 2)}- x`).join("\n"))).not.toThrow();
  });
});

describe("<StudioMarkdown>", () => {
  it("escapes raw HTML from the source", () => {
    const out = html('<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">');
    expect(out).not.toContain("<script>");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;script&gt;");
  });

  it("never renders javascript: links", () => {
    const out = html("[x](javascript:alert(1)) [y](https://ok.com)");
    expect(out).not.toMatch(/javascript:/i);
    expect(out).toContain('href="https://ok.com"');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
  });

  it("offsets headings and renders tables, code and lists", () => {
    const out = html("# A\n## B\n\n| x |\n|---|\n| 1 |\n\n```js\nlet a = 1;\n```\n\n- item");
    expect(out).toContain("<h2");
    expect(out).toContain("<h3");
    expect(out).toContain("<table");
    expect(out).toContain('<pre dir="ltr"');
    expect(out).toContain("let a = 1;");
    expect(out).toContain("<ul");
  });

  it("does not nest anchors", () => {
    const out = html("[see https://a.com](https://b.com)");
    expect(out.match(/<a /g)).toHaveLength(1);
  });

  it("passes the text direction through", () => {
    expect(html("نص", { dir: "rtl" })).toContain('dir="rtl"');
  });
});

import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { parseInline, parseMarkdown, runsText } from "@/lib/studio/publish/markdown";
import { buildLessonDeck, deckModel, LAYOUT, splitRuns, xmlEscape } from "@/lib/studio/publish/pptx";
import { extractPptx } from "@/lib/ai/rag/extract/pptx";
import { LessonContentSchema } from "@/lib/studio/schemas";

const content = (extra = {}) =>
  LessonContentSchema.parse({
    markdown: [
      "# Variables",
      "",
      "A **variable** stores a value. Use `let` for values that change.",
      "",
      "## Declaring",
      "",
      "- Use `const` by default",
      "- Use *let* when the value changes",
      "  - nested point",
      "1. First step",
      "2. Second step",
      "",
      "```js",
      "const x = 1;",
      "let y = x + 1;",
      "```",
      "",
      "> Naming is hard.",
      "",
      "| Keyword | Reassign |",
      "| --- | --- |",
      "| const | no |",
      "| let | yes |",
    ].join("\n"),
    keyPoints: ["Prefer const", "Name things clearly"],
    examples: [{ title: "Counter", body: "Increment with `count += 1`." }],
    glossary: [{ term: "Variable", definition: "A named value." }],
    summary: "Variables hold values.",
    activity: "Declare three variables.",
    readingMinutes: 6,
    ...extra,
  });

describe("markdown", () => {
  it("parses inline emphasis into runs", () => {
    expect(parseInline("A **bold** and *it* and `code` [link](http://x)")).toEqual([
      { text: "A " },
      { text: "bold", bold: true },
      { text: " and " },
      { text: "it", italic: true },
      { text: " and " },
      { text: "code", code: true },
      { text: " link" },
    ]);
  });

  it("keeps snake_case words intact", () => {
    expect(runsText(parseInline("use my_var_name here"))).toBe("use my_var_name here");
  });

  it("parses block structure", () => {
    const blocks = parseMarkdown(content().markdown);
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "heading",
      "bullet",
      "bullet",
      "bullet",
      "number",
      "number",
      "code",
      "quote",
      "table",
    ]);
    expect(blocks[5]).toMatchObject({ type: "bullet", depth: 1 });
    expect(blocks[8]).toEqual({ type: "code", language: "js", lines: ["const x = 1;", "let y = x + 1;"] });
    expect(blocks[10].rows).toHaveLength(2);
  });

  it("keeps unclosed code fences and unknown text", () => {
    const blocks = parseMarkdown("```\ncode only");
    expect(blocks).toEqual([{ type: "code", language: "", lines: ["code only"] }]);
  });
});

describe("splitRuns", () => {
  it("splits long text at sentence boundaries without losing characters", () => {
    const text = Array.from({ length: 30 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
    const pieces = splitRuns([{ text }], 120);
    expect(pieces.length).toBeGreaterThan(1);
    for (const p of pieces) expect(runsText(p).length).toBeLessThanOrEqual(120);
    expect(pieces.map(runsText).join(" ")).toBe(text);
  });

  it("splits a single huge word", () => {
    const pieces = splitRuns([{ text: "x".repeat(250) }], 100);
    expect(pieces.map(runsText).join("")).toBe("x".repeat(250));
  });
});

describe("deckModel", () => {
  it("builds cover, sections and closing slides, dropping a duplicate lesson title", () => {
    const slides = deckModel({ language: "en", lessonTitle: "Variables", lessonNumber: "1.1", content: content() });
    expect(slides[0]).toMatchObject({ kind: "cover", title: "1.1 Variables", subtitle: "6 min read" });
    const titles = slides.slice(1).map((s) => s.title);
    expect(titles).toEqual(["Introduction", "Declaring", "Key points", "Example: Counter", "Glossary", "Practice activity", "Summary"]);
  });

  it("uses Arabic labels for Arabic courses", () => {
    const slides = deckModel({ language: "ar", lessonTitle: "المتغيرات", content: content() });
    expect(slides.map((s) => s.title)).toContain("النقاط الرئيسية");
    expect(slides[0].subtitle).toBe("قراءة 6 دقيقة");
  });

  it("paginates long sections so no slide exceeds the line budget", () => {
    const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i}. ${"word ".repeat(40)}`).join("\n\n");
    const slides = deckModel({ language: "en", lessonTitle: "L", content: content({ markdown: `## Long\n\n${long}` }) });
    const longSlides = slides.filter((s) => s.title.startsWith("Long"));
    expect(longSlides.length).toBeGreaterThan(3);
    expect(longSlides[0].title).toBe(`Long (1/${longSlides.length})`);
    for (const slide of longSlides) {
      const used = slide.paras.reduce((sum, p, i) => sum + p.lines + (i ? LAYOUT.paragraphGap : 0), 0);
      // (no code blocks here, so every gap counts)
      expect(used).toBeLessThanOrEqual(LAYOUT.linesPerSlide + 0.01);
    }
  });
});

describe("buildLessonDeck", () => {
  it("produces a valid pptx the course AI pipeline can read", async () => {
    const { buffer, slideCount } = await buildLessonDeck({
      language: "en",
      lessonTitle: "Variables & <Types>",
      lessonNumber: "1.1",
      courseTitle: "JS 101",
      moduleTitle: "Basics",
      content: content(),
    });
    const zip = await JSZip.loadAsync(buffer);
    for (const part of [
      "[Content_Types].xml",
      "_rels/.rels",
      "ppt/presentation.xml",
      "ppt/slideMasters/slideMaster1.xml",
      "ppt/slideLayouts/slideLayout1.xml",
      "ppt/theme/theme1.xml",
    ]) {
      expect(zip.file(part), part).toBeTruthy();
    }
    const { pages } = await extractPptx(buffer);
    expect(pages).toHaveLength(slideCount);
    expect(pages[0].title).toBe("1.1 Variables & <Types>");
    expect(pages[1].text).toContain("A variable stores a value.");
    expect(pages.map((p) => p.title)).toContain("Glossary");
  });

  it("marks Arabic paragraphs right-to-left", async () => {
    const { buffer } = await buildLessonDeck({
      language: "ar",
      lessonTitle: "المتغيرات",
      content: content({ markdown: "المتغير يحفظ قيمة مثل API داخل البرنامج." }),
    });
    const zip = await JSZip.loadAsync(buffer);
    const slide = await zip.file("ppt/slides/slide2.xml").async("text");
    expect(slide).toContain('algn="r" rtl="1"');
    expect(slide).toContain("‫المتغيرManual".replace("Manual", " يحفظ"));
    const { pages } = await extractPptx(buffer);
    expect(pages[1].text).toContain("المتغير يحفظ قيمة");
  });

  it("pins English paragraphs and code left-to-right, so an Arabic page can't reorder them", async () => {
    const { buffer } = await buildLessonDeck({
      language: "en",
      lessonTitle: "Singleton",
      content: content({ markdown: ["Keep the stored reference.", "", "```java", "} catch (Exception e) {", "```"].join("\n") }),
    });
    const zip = await JSZip.loadAsync(buffer);
    const slide = await zip.file("ppt/slides/slide2.xml").async("text");
    expect(slide).toContain("‪Keep the stored reference.‬");
    expect(slide).toContain("‪} catch (Exception e) {‬");
    expect(slide).not.toContain("‫");
  });

  it("keeps code indentation with no-break spaces", async () => {
    const { buffer } = await buildLessonDeck({
      language: "en",
      lessonTitle: "Indent",
      content: content({ markdown: ["```java", "class A {", "    int x;", "}", "```"].join("\n") }),
    });
    const zip = await JSZip.loadAsync(buffer);
    const slide = await zip.file("ppt/slides/slide2.xml").async("text");
    expect(slide).toContain("‪    int x;‬");
  });

  it("uses the app font for text and keeps a monospace face for code", async () => {
    const { buffer } = await buildLessonDeck({ language: "en", lessonTitle: "Fonts", content: content() });
    const zip = await JSZip.loadAsync(buffer);
    const theme = await zip.file("ppt/theme/theme1.xml").async("text");
    const slide = await zip.file("ppt/slides/slide2.xml").async("text");
    expect(theme).toContain('typeface="IBM Plex Sans Arabic"');
    expect(theme).not.toContain("Arial");
    expect(slide).toContain('<a:latin typeface="IBM Plex Sans Arabic"/>');
    expect(slide).toContain('<a:latin typeface="Courier New"/>');
  });

  it("escapes XML", () => {
    expect(xmlEscape(`a<b>&"c'\u0001`)).toBe("a&lt;b&gt;&amp;&quot;c&apos;");
  });
});

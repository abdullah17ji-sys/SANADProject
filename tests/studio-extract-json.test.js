import { describe, expect, it, vi } from "vitest";

vi.mock("@/mastra", () => ({ mastra: {} }));

const { extractJson } = await import("@/mastra/studio/generate-structured");

describe("extractJson", () => {
  it("parses JSON whose string values contain Markdown code fences", () => {
    const value = { markdown: "# Lesson\n\n```js\nconst app = express();\n```\n", readingMinutes: 5 };
    expect(extractJson(JSON.stringify(value))).toEqual(value);
  });

  it("unwraps a fenced reply", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("finds JSON after prose", () => {
    expect(extractJson('Here it is: {"a":[1,2]} done')).toEqual({ a: [1, 2] });
  });

  it("throws when there is no JSON", () => {
    expect(() => extractJson("no json here")).toThrow(SyntaxError);
  });
});

const { fixEscapedText } = await import("@/mastra/studio/generate-structured");

describe("fixEscapedText", () => {
  it("decodes double-escaped line breaks in nested strings", () => {
    const input = { markdown: '# Title\\n\\nBody with \\"quote\\"\\n- item', keyPoints: ["a\\nb\\nc"] };
    expect(fixEscapedText(input)).toEqual({ markdown: '# Title\n\nBody with "quote"\n- item', keyPoints: ["a\nb\nc"] });
  });

  it("decodes several escaping layers", () => {
    expect(fixEscapedText("one\\\\ntwo\\\\nthree")).toBe("one\ntwo\nthree");
  });

  it("fixes literal breaks in prose but keeps escapes inside code", () => {
    const md = 'Intro\\n\\nMore text\n```js\nconsole.log("a\\nb");\n```\nUse `"\\n"` to split.\\nEnd';
    expect(fixEscapedText(md)).toBe('Intro\n\nMore text\n```js\nconsole.log("a\\nb");\n```\nUse `"\\n"` to split.\nEnd');
  });

  it("repairs one-line fences and line-start slips inside code", () => {
    expect(fixEscapedText("Run:\n```bash\\nnpm init -y\\n```\nDone")).toBe("Run:\n```bash\nnpm init -y\n```\nDone");
    expect(fixEscapedText('```js\nconst a = 1;\n\\n// next\nlog("x\\ny");\n```')).toBe(
      '```js\nconst a = 1;\n\n// next\nlog("x\\ny");\n```',
    );
  });

  it("never touches code fields", () => {
    const scene = { code: { language: "js", source: 'console.log("a\\nb");\nrun();' } };
    expect(fixEscapedText(scene)).toEqual(scene);
  });

  it("keeps non-strings", () => {
    expect(fixEscapedText({ n: 3, ok: true, x: null })).toEqual({ n: 3, ok: true, x: null });
  });
});

import { describe, expect, it } from "vitest";
import { highlightCode, quizPlainText, splitQuizText } from "@/components/learning/quiz-text";

const PROMPT = [
  "Given the classic lazy singleton below, which change makes it thread-safe?",
  "```java",
  "public class Logger {",
  "    private static Logger instance;",
  "}",
  "```",
].join("\n");

describe("splitQuizText", () => {
  it("separates the question from its fenced code block", () => {
    expect(splitQuizText(PROMPT)).toEqual([
      { type: "text", value: "Given the classic lazy singleton below, which change makes it thread-safe?" },
      { type: "code", lang: "java", value: "public class Logger {\n    private static Logger instance;\n}" },
    ]);
  });

  it("keeps plain text as one part and tolerates an unclosed fence", () => {
    expect(splitQuizText("Use `volatile`.")).toEqual([{ type: "text", value: "Use `volatile`." }]);
    expect(splitQuizText("Look:\n```js\nlet x = 1;")).toEqual([
      { type: "text", value: "Look:" },
      { type: "code", lang: "js", value: "let x = 1;" },
    ]);
  });

  it("gives a plain version for labels and summaries", () => {
    expect(quizPlainText("Mark **one** `final` field")).toBe("Mark one final field");
    expect(quizPlainText(PROMPT).split("\n")[0]).toMatch(/^Given the classic/);
  });
});

describe("highlightCode", () => {
  const kinds = (code, lang) =>
    highlightCode(code, lang)
      .filter((t) => t.kind !== "plain")
      .map((t) => [t.kind, t.text]);

  it("colours Java keywords, types, strings, numbers, annotations and comments", () => {
    expect(kinds('@Override public static Logger get() { return "x" + 42; } // done', "java")).toEqual([
      ["annotation", "@Override"],
      ["keyword", "public"],
      ["keyword", "static"],
      ["type", "Logger"],
      ["keyword", "return"],
      ["string", '"x"'],
      ["number", "42"],
      ["comment", "// done"],
    ]);
  });

  it("treats # as a comment only in hash-comment languages", () => {
    expect(kinds("x = 1  # note", "python")).toContainEqual(["comment", "# note"]);
    expect(kinds("#include <x>", "c")).not.toContainEqual(["comment", "#include <x>"]);
  });

  it("never loses or reorders characters", () => {
    const code = 'if (a < b && s == "q\\"x") { /* c */ return 1.5f; }';
    expect(highlightCode(code, "java").map((t) => t.text).join("")).toBe(code);
  });
});

import { describe, it, expect } from "vitest";
import {
  createQuizSchema,
  questionSchema,
  quizFieldErrors,
  QUIZ_LIMITS,
} from "@/lib/quizzes/validation";

const COURSE = "22222222-2222-4222-8222-222222222222";

const mcq = (over = {}) => ({
  type: "mcq",
  difficulty: "easy",
  text: "What is a variable?",
  options: ["A box for values", "A loop", "A file"],
  answer: "A box for values",
  ...over,
});

describe("quiz input validation", () => {
  it("accepts a title with no duration (duration is optional)", () => {
    const r = createQuizSchema.safeParse({
      courseId: COURSE,
      title: "  Basics  ",
      duration: "",
    });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ title: "Basics", duration: null });
  });

  it("parses a numeric duration and rejects 0, decimals and over-limit values", () => {
    expect(
      createQuizSchema.safeParse({
        courseId: COURSE,
        title: "A",
        duration: "15",
      }).data.duration,
    ).toBe(15);
    for (const duration of [
      "0",
      "1.5",
      "-3",
      "abc",
      String(QUIZ_LIMITS.durationMax + 1),
    ]) {
      expect(
        createQuizSchema.safeParse({ courseId: COURSE, title: "A", duration })
          .success,
      ).toBe(false);
    }
  });

  it("rejects blank and over-long titles", () => {
    expect(
      createQuizSchema.safeParse({
        courseId: COURSE,
        title: "   ",
        duration: "",
      }).success,
    ).toBe(false);
    expect(
      createQuizSchema.safeParse({
        courseId: COURSE,
        title: "x".repeat(QUIZ_LIMITS.titleMax + 1),
        duration: "",
      }).success,
    ).toBe(false);
  });
});

describe("question validation", () => {
  it("accepts a valid multiple-choice question and drops blank options", () => {
    const r = questionSchema.safeParse(
      mcq({ options: ["A box for values", " ", "A loop", ""] }),
    );
    expect(r.success).toBe(true);
    expect(r.data.options).toEqual(["A box for values", "A loop"]);
  });

  it("requires the answer to be one of the options", () => {
    const r = questionSchema.safeParse(mcq({ answer: "Something else" }));
    expect(r.success).toBe(false);
    expect(quizFieldErrors(r.error)).toEqual({
      answer: "answer_not_in_options",
    });
  });

  it("needs at least two options and rejects duplicates", () => {
    const few = questionSchema.safeParse(
      mcq({ options: ["Only one"], answer: "Only one" }),
    );
    expect(quizFieldErrors(few.error)).toEqual({ options: "options_count" });

    const dup = questionSchema.safeParse(
      mcq({ options: ["Same", "Same"], answer: "Same" }),
    );
    expect(quizFieldErrors(dup.error)).toEqual({
      options: "options_duplicate",
    });
  });

  it("caps the number of options", () => {
    const options = Array.from(
      { length: QUIZ_LIMITS.optionsMax + 1 },
      (_, i) => `Option ${i}`,
    );
    const r = questionSchema.safeParse(mcq({ options, answer: "Option 0" }));
    expect(quizFieldErrors(r.error)).toEqual({ options: "options_count" });
  });

  it("short-answer questions ignore options and only need an expected answer", () => {
    const r = questionSchema.safeParse(
      mcq({ type: "short_answer", options: ["x", "y"], answer: "42" }),
    );
    expect(r.success).toBe(true);
    expect(r.data.options).toEqual([]);
  });

  it("rejects unknown types, difficulties and empty text or answer", () => {
    expect(questionSchema.safeParse(mcq({ type: "essay" })).success).toBe(
      false,
    );
    expect(
      questionSchema.safeParse(mcq({ difficulty: "extreme" })).success,
    ).toBe(false);
    expect(questionSchema.safeParse(mcq({ text: "  " })).success).toBe(false);
    expect(questionSchema.safeParse(mcq({ answer: "" })).success).toBe(false);
  });
});

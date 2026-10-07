import { describe, it, expect } from "vitest";
import {
  checkSurveyAnswers,
  createSurveyQuestionSchema,
  surveyFieldErrors,
  surveyQuestionSchema,
} from "@/lib/surveys/validation";

const COURSE = "22222222-2222-4222-8222-222222222222";
const R = "44444444-4444-4444-8444-444444444441";
const M = "44444444-4444-4444-8444-444444444442";
const T = "44444444-4444-4444-8444-444444444443";
const questions = [
  { id: R, type: "rating", options: [] },
  { id: M, type: "multiple_choice", options: ["Videos", "Quizzes"] },
  { id: T, type: "open_text", options: [] },
];

describe("survey question", () => {
  it("keeps options only for multiple choice, trimmed, blanks dropped", () => {
    const mc = surveyQuestionSchema.parse({
      type: "multiple_choice",
      text: "  Best part? ",
      options: [" Videos ", "", "Quizzes"],
    });
    expect(mc).toEqual({
      type: "multiple_choice",
      text: "Best part?",
      options: ["Videos", "Quizzes"],
    });
    const rating = surveyQuestionSchema.parse({
      type: "rating",
      text: "Rate it",
      options: ["x", "y"],
    });
    expect(rating.options).toEqual([]);
  });

  it.each([
    [["only one"], "options_count"],
    [["a", "b", "c", "d", "e", "f", "g", "h", "i"], "options_count"],
    [["same", "same"], "options_duplicate"],
    [["ok", "x".repeat(201)], "option_too_long"],
  ])("rejects multiple-choice options %j (%s)", (options, code) => {
    const r = createSurveyQuestionSchema.safeParse({
      courseId: COURSE,
      question: { type: "multiple_choice", text: "Q", options },
    });
    expect(r.success).toBe(false);
    expect(surveyFieldErrors(r.error).options).toBe(code);
  });

  it("requires text and a known type", () => {
    const r = createSurveyQuestionSchema.safeParse({
      courseId: COURSE,
      question: { type: "essay", text: "  " },
    });
    expect(r.success).toBe(false);
    const fields = surveyFieldErrors(r.error);
    expect(fields.text).toBe("required");
    expect(fields.type).toBe("invalid");
  });
});

describe("student answers", () => {
  it("accepts a full set and drops an empty open answer", () => {
    expect(
      checkSurveyAnswers(questions, { [R]: "4", [M]: " Videos ", [T]: "  " }),
    ).toEqual({ answers: { [R]: 4, [M]: "Videos" }, errors: {} });
  });

  it("requires rating and multiple choice, open text is optional", () => {
    expect(checkSurveyAnswers(questions, {}).errors).toEqual({
      [R]: "required",
      [M]: "required",
    });
  });

  it("rejects a rating outside 1–5 and an option that doesn't exist", () => {
    const { errors } = checkSurveyAnswers(questions, { [R]: 6, [M]: "Slides" });
    expect(errors).toEqual({ [R]: "required", [M]: "required" });
  });

  it("flags an open answer that is too long", () => {
    const { errors } = checkSurveyAnswers(questions, {
      [R]: 5,
      [M]: "Quizzes",
      [T]: "x".repeat(2001),
    });
    expect(errors).toEqual({ [T]: "too_long" });
  });

  it("ignores input that isn't an object", () => {
    expect(checkSurveyAnswers(questions, ["a"]).answers).toEqual({});
  });
});

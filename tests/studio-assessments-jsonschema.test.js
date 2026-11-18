import { describe, expect, it } from "vitest";
import { z } from "zod";
import { finalExamDraftSchema, lessonQuizDraftSchema } from "@/lib/studio/assessments/generation";

// generateStructured sends z.toJSONSchema(schema) to the model; the draft schemas must convert.
describe("draft schemas -> JSON Schema", () => {
  it.each([
    ["lesson quiz", lessonQuizDraftSchema({ objectiveCount: 3 })],
    ["final exam", finalExamDraftSchema({ moduleIds: ["m1", "m2"], outcomeCount: 4 })],
  ])("%s converts with both question variants", (_name, schema) => {
    const text = JSON.stringify(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }));
    expect(text).toContain("true_false");
    expect(text).toContain("answerIndex");
    expect(text).toContain('"answer"');
  });
});

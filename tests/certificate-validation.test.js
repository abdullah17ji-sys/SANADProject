import { describe, it, expect } from "vitest";
import {
  certificateFieldErrors,
  certificateSettingsSchema,
  CODE_PATTERN,
} from "@/lib/certificates/validation";

const COURSE = "22222222-2222-4222-8222-222222222222";

describe("certificate settings", () => {
  it("reads checkboxes, an empty minimum and an empty name", () => {
    expect(
      certificateSettingsSchema.parse({
        courseId: COURSE,
        requireMaterials: "on",
        requireSurvey: null,
        minQuizScore: "  ",
        instructorName: "   ",
      }),
    ).toEqual({
      courseId: COURSE,
      requireMaterials: true,
      requireSurvey: false,
      minQuizScore: null,
      instructorName: null,
    });
  });

  it("keeps a whole-number minimum and a trimmed name", () => {
    const r = certificateSettingsSchema.parse({
      courseId: COURSE,
      minQuizScore: "70",
      instructorName: "  د. خالد ",
    });
    expect(r.minQuizScore).toBe(70);
    expect(r.instructorName).toBe("د. خالد");
  });

  it.each(["101", "-1", "7.5", "abc"])("rejects minimum %s", (minQuizScore) => {
    const r = certificateSettingsSchema.safeParse({
      courseId: COURSE,
      minQuizScore,
      instructorName: "",
    });
    expect(r.success).toBe(false);
    expect(certificateFieldErrors(r.error).minQuizScore).toBe("invalid");
  });

  it("rejects a name over 120 characters", () => {
    const r = certificateSettingsSchema.safeParse({
      courseId: COURSE,
      instructorName: "x".repeat(121),
    });
    expect(certificateFieldErrors(r.error).instructorName).toBe("too_long");
  });
});

describe("certificate codes", () => {
  it.each(["mAObgSC85EuT", "abc_DEF-1234"])("accepts %s", (code) => {
    expect(CODE_PATTERN.test(code)).toBe(true);
  });
  it.each(["short", "has space here", "a+b/c=d12345", "x".repeat(65)])(
    "rejects %s",
    (code) => {
      expect(CODE_PATTERN.test(code)).toBe(false);
    },
  );
});

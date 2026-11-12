import { describe, it, expect } from "vitest";
import {
  createCourseSchema,
  updateCourseSchema,
  canTransition,
  detectMaterialType,
  buildStoragePath,
  isPathInCourse,
  titleFromFileName,
  fieldErrors,
  materialMetadataSchema,
  MATERIAL_TYPES,
} from "@/lib/courses/validation";

const ACADEMY = "11111111-1111-4111-8111-111111111111";
const COURSE = "22222222-2222-4222-8222-222222222222";

describe("course input validation", () => {
  it("accepts a minimal course and defaults price to 0 (free)", () => {
    const r = createCourseSchema.safeParse({
      academyId: ACADEMY,
      title: "Algebra",
      price: "",
    });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({
      title: "Algebra",
      price: 0,
      description: null,
      category: null,
    });
  });

  it("trims the title and rejects whitespace-only titles (CRS-003/004)", () => {
    expect(
      createCourseSchema.safeParse({
        academyId: ACADEMY,
        title: "  ",
        price: 0,
      }).success,
    ).toBe(false);
    const r = createCourseSchema.safeParse({
      academyId: ACADEMY,
      title: "  Algebra  ",
      price: 0,
    });
    expect(r.data.title).toBe("Algebra");
  });

  it("rejects negative, non-numeric and over-precise prices (CRS-006/008)", () => {
    for (const price of ["-50", "abc", "10.555", "Infinity"]) {
      expect(
        createCourseSchema.safeParse({ academyId: ACADEMY, title: "A", price })
          .success,
      ).toBe(false);
    }
    expect(
      createCourseSchema.safeParse({
        academyId: ACADEMY,
        title: "A",
        price: "99.50",
      }).data.price,
    ).toBe(99.5);
  });

  it("rejects titles over the limit instead of truncating silently (CRS-011)", () => {
    expect(
      createCourseSchema.safeParse({
        academyId: ACADEMY,
        title: "x".repeat(121),
        price: 0,
      }).success,
    ).toBe(false);
  });

  it("keeps Arabic text and emoji intact (CRS-010/104)", () => {
    const r = createCourseSchema.safeParse({
      academyId: ACADEMY,
      title: "مقدمة في الجبر 📐",
      price: 0,
    });
    expect(r.data.title).toBe("مقدمة في الجبر 📐");
  });

  it("requires real uuids for ids, so forged ids never reach the database", () => {
    expect(
      createCourseSchema.safeParse({ academyId: "abc", title: "A", price: 0 })
        .success,
    ).toBe(false);
    expect(
      updateCourseSchema.safeParse({
        courseId: "1 OR 1=1",
        title: "A",
        price: 0,
      }).success,
    ).toBe(false);
  });

  it("maps errors to one code per field", () => {
    const r = createCourseSchema.safeParse({
      academyId: ACADEMY,
      title: "",
      price: "-1",
    });
    expect(fieldErrors(r.error)).toMatchObject({
      title: "required",
      price: "required",
    });
  });
});

describe("status transitions", () => {
  it.each([
    ["draft", "published", true],
    ["published", "archived", true],
    ["archived", "published", true],
    ["published", "draft", true],
    ["draft", "archived", false],
    ["archived", "draft", false],
    ["draft", "draft", false],
    ["published", "deleted", false],
  ])("%s -> %s is %s", (from, to, ok) => {
    expect(canTransition(from, to)).toBe(ok);
  });
});

describe("material type detection", () => {
  it.each([
    ["notes.pdf", "application/pdf", "pdf"],
    ["NOTES.PDF", "", "pdf"],
    ["lecture.mp4", "video/mp4", "video"],
    ["diagram.png", "image/png", "image"],
    [
      "slides.pptx",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "presentation",
    ],
    ["slides.key", "", "presentation"],
    [
      "essay.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "document",
    ],
    ["data.csv", "text/csv", "document"],
    ["archive.zip", "application/zip", "other"],
    ["noextension", "", "other"],
    ["PHOTO.JPG", "", "image"],
    ["diagram.webp", "application/octet-stream", "image"],
    ["clip.MOV", "", "video"],
    ["lecture.webm", "application/octet-stream", "video"],
    ["photo.jpg", "video/mp4", "video"],
    ["clip.mp4", "text/plain", "document"],
  ])("%s (%s) -> %s", (name, mime, type) => {
    expect(detectMaterialType(name, mime)).toBe(type);
  });
});

describe("material upload metadata", () => {
  it("accepts and trims custom titles with every existing type", () => {
    for (const type of MATERIAL_TYPES) {
      expect(
        materialMetadataSchema.parse({ title: "  Custom lesson  ", type }),
      ).toEqual({ title: "Custom lesson", type });
    }
    expect(
      materialMetadataSchema.parse({ title: "x".repeat(200), type: "other" })
        .title,
    ).toHaveLength(200);
  });

  it.each(["", "   ", "x".repeat(201)])("rejects invalid title %j", (title) => {
    expect(
      materialMetadataSchema.safeParse({ title, type: "pdf" }).success,
    ).toBe(false);
  });

  it("rejects missing metadata and invented types", () => {
    expect(
      materialMetadataSchema.safeParse({ title: "Lesson", type: "audio" })
        .success,
    ).toBe(false);
    expect(materialMetadataSchema.safeParse({}).success).toBe(false);
  });
});

describe("storage paths", () => {
  it("puts every upload inside the course folder, without the original name", () => {
    const p = buildStoragePath(COURSE, "ملخص الدرس.PDF", "abc-123");
    expect(p).toBe(`${COURSE}/abc-123.pdf`);
    expect(isPathInCourse(p, COURSE)).toBe(true);
  });

  it("rejects paths outside the course folder or with traversal", () => {
    const other = "33333333-3333-4333-8333-333333333333";
    expect(isPathInCourse(`${other}/abc.pdf`, COURSE)).toBe(false);
    expect(isPathInCourse(`${COURSE}/../${other}/abc.pdf`, COURSE)).toBe(false);
    expect(isPathInCourse(`${COURSE}/sub/abc.pdf`, COURSE)).toBe(false);
    expect(isPathInCourse(`x${COURSE}/abc.pdf`, COURSE)).toBe(false);
  });

  it("derives a readable title from the file name", () => {
    expect(titleFromFileName("ملخص الدرس الأول.pdf")).toBe("ملخص الدرس الأول");
    expect(titleFromFileName(".pdf")).toBe("file");
  });
});

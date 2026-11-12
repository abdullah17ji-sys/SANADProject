import { describe, it, expect } from "vitest";
import {
  createAcademySchema,
  updateAcademySchema,
  logoError,
  buildLogoPath,
  isLogoPathInAcademy,
  MAX_LOGO_BYTES,
} from "@/lib/academies/validation";

const ACADEMY = "11111111-1111-4111-8111-111111111111";
const base = {
  name: "Al-Noor Academy",
  slug: "al-noor",
  description: "",
  primaryColor: "#0F766E",
};

const ok = (input) => createAcademySchema.safeParse({ ...base, ...input });
const issueField = (r) => r.error.issues[0].path[0];

describe("name (ACD-010..012)", () => {
  it("trims and accepts 2..80 characters, including Arabic", () => {
    expect(ok({ name: "  أكاديمية النور  " }).data.name).toBe("أكاديمية النور");
    expect(ok({ name: "ab" }).success).toBe(true);
    expect(ok({ name: "x".repeat(80) }).success).toBe(true);
  });

  it("rejects empty, whitespace-only, 1 and 81 characters", () => {
    for (const name of ["", "   ", "a", "x".repeat(81), undefined]) {
      const r = ok({ name });
      expect(r.success).toBe(false);
      expect(issueField(r)).toBe("name");
    }
  });
});

describe("description (ACD-013)", () => {
  it("is optional and empty becomes null", () => {
    expect(ok({ description: "   " }).data.description).toBeNull();
    expect(ok({ description: undefined }).data.description).toBeNull();
  });

  it("allows 1000 characters and rejects 1001", () => {
    expect(ok({ description: "d".repeat(1000) }).success).toBe(true);
    expect(ok({ description: "d".repeat(1001) }).success).toBe(false);
  });
});

describe("URL slug (ACD-014..018)", () => {
  it("lower-cases and trims", () => {
    expect(ok({ slug: "  Al-Noor-2026 " }).data.slug).toBe("al-noor-2026");
  });

  it("accepts 3..40 of a-z, 0-9 and single inner hyphens", () => {
    for (const slug of ["abc", "a1b", "my-academy", "x".repeat(40), "123"]) {
      expect(ok({ slug }).success).toBe(true);
    }
  });

  it.each([
    ["", "required"],
    ["ab", "too short"],
    ["x".repeat(41), "too long"],
    ["-abc", "leading hyphen"],
    ["abc-", "trailing hyphen"],
    ["ab--c", "double hyphen"],
    ["my academy", "space"],
    ["my_academy", "underscore"],
    ["أكاديمية", "non-Latin"],
    ["café", "accented"],
    ["a/b", "slash"],
    ["../x", "traversal"],
  ])("rejects %j (%s)", (slug) => {
    const r = ok({ slug });
    expect(r.success).toBe(false);
    expect(issueField(r)).toBe("slug");
  });
});

describe("brand color (ACD-019)", () => {
  it("normalises #RRGGBB to lower case", () => {
    expect(ok({ primaryColor: "#0F766E" }).data.primaryColor).toBe("#0f766e");
  });

  it("is optional", () => {
    expect(ok({ primaryColor: "" }).data.primaryColor).toBeNull();
    expect(ok({ primaryColor: undefined }).data.primaryColor).toBeNull();
  });

  it.each(["red", "#fff", "0f766e", "#0f766g", "#0f766e00", "url(x)"])(
    "rejects %j",
    (primaryColor) => {
      const r = ok({ primaryColor });
      expect(r.success).toBe(false);
      expect(issueField(r)).toBe("primaryColor");
    },
  );
});

describe("visibility settings (ACD-020)", () => {
  it("reads HTML checkboxes: 'on' is true, missing is false", () => {
    const on = ok({ visible: "on", maintenance: "on" }).data;
    expect(on.visible).toBe(true);
    expect(on.maintenance).toBe(true);
    const off = ok({}).data;
    expect(off.visible).toBe(false);
    expect(off.maintenance).toBe(false);
  });

  it("never treats other strings as true", () => {
    const d = ok({ visible: "false", maintenance: "0" }).data;
    expect(d.visible).toBe(false);
    expect(d.maintenance).toBe(false);
  });
});

describe("update schema (ACD-030)", () => {
  it("requires a valid academy id", () => {
    expect(
      updateAcademySchema.safeParse({ ...base, academyId: ACADEMY }).success,
    ).toBe(true);
    expect(
      updateAcademySchema.safeParse({ ...base, academyId: "nope" }).success,
    ).toBe(false);
    expect(updateAcademySchema.safeParse(base).success).toBe(false);
  });
});

describe("logo file checks (ACD-040..043)", () => {
  const file = (type, size) => ({ type, size });

  it("accepts PNG, JPEG and WebP up to 2 MB", () => {
    expect(logoError(file("image/png", 1000))).toBeNull();
    expect(logoError(file("image/jpeg", MAX_LOGO_BYTES))).toBeNull();
    expect(logoError(file("image/webp", 10))).toBeNull();
  });

  it("rejects SVG, GIF, PDF and unknown types", () => {
    for (const type of ["image/svg+xml", "image/gif", "application/pdf", ""]) {
      expect(logoError(file(type, 10))).toBe("logo_type");
    }
  });

  it("rejects files over 2 MB and empty files", () => {
    expect(logoError(file("image/png", MAX_LOGO_BYTES + 1))).toBe("logo_size");
    expect(logoError(file("image/png", 0))).toBe("logo_size");
  });
});

describe("logo storage path (ACD-044)", () => {
  it("puts the file in the academy's folder with an extension from its MIME type", () => {
    expect(buildLogoPath(ACADEMY, "image/jpeg", "abc-123")).toBe(
      `${ACADEMY}/abc-123.jpg`,
    );
    expect(buildLogoPath(ACADEMY, "image/png", "r")).toBe(`${ACADEMY}/r.png`);
  });

  it("accepts only paths inside that academy's folder", () => {
    expect(isLogoPathInAcademy(`${ACADEMY}/abc-123.png`, ACADEMY)).toBe(true);
    expect(isLogoPathInAcademy(`${ACADEMY}/abc.webp`, ACADEMY)).toBe(true);
  });

  it.each([
    "22222222-2222-4222-8222-222222222222/abc.png",
    `${ACADEMY}/../x.png`,
    `${ACADEMY}/sub/abc.png`,
    `${ACADEMY}/abc.svg`,
    `${ACADEMY}/abc`,
    `x${ACADEMY}/abc.png`,
    "",
  ])("rejects %j", (path) => {
    expect(isLogoPathInAcademy(path, ACADEMY)).toBe(false);
  });

  it("rejects non-strings and a missing academy id", () => {
    expect(isLogoPathInAcademy(null, ACADEMY)).toBe(false);
    expect(isLogoPathInAcademy(`${ACADEMY}/a.png`, "")).toBe(false);
  });
});

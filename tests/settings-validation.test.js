import { describe, it, expect } from "vitest";
import {
  contactSchema,
  policiesSchema,
  updateGeneralSchema,
  maintenanceSchema,
  POLICY_MAX,
} from "@/lib/academies/validation";

const ID = "3f8e1b7e-6c1a-4d4e-9c1e-0a1b2c3d4e5f";

describe("contactSchema", () => {
  it("turns empty optional fields into null", () => {
    const r = contactSchema.parse({
      academyId: ID,
      contactEmail: "",
      supportUrl: "",
      socialTwitter: "",
    });
    expect(r.contactEmail).toBeNull();
    expect(r.supportUrl).toBeNull();
    expect(r.socialTwitter).toBeNull();
  });

  it("accepts a valid email and https links", () => {
    const r = contactSchema.parse({
      academyId: ID,
      contactEmail: "hello@sanad.app",
      socialYoutube: "https://youtube.com/@sanad",
    });
    expect(r.contactEmail).toBe("hello@sanad.app");
    expect(r.socialYoutube).toBe("https://youtube.com/@sanad");
  });

  it("rejects a bad email and non-http links", () => {
    expect(
      contactSchema.safeParse({ academyId: ID, contactEmail: "nope" }).success,
    ).toBe(false);
    expect(
      contactSchema.safeParse({
        academyId: ID,
        supportUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);
    expect(
      contactSchema.safeParse({ academyId: ID, socialTwitter: "twitter.com/x" })
        .success,
    ).toBe(false);
  });
});

describe("policiesSchema", () => {
  it("limits the length", () => {
    expect(
      policiesSchema.safeParse({
        academyId: ID,
        privacyPolicy: "a".repeat(POLICY_MAX),
      }).success,
    ).toBe(true);
    expect(
      policiesSchema.safeParse({
        academyId: ID,
        termsOfService: "a".repeat(POLICY_MAX + 1),
      }).success,
    ).toBe(false);
  });
});

describe("updateGeneralSchema", () => {
  const base = {
    academyId: ID,
    name: "Sanad",
    slug: "sanad",
  };

  it("accepts the settings fields", () => {
    const r = updateGeneralSchema.parse({
      ...base,
      tagline: "Learn",
      visible: "on",
    });
    expect(r.tagline).toBe("Learn");
    expect(r.visible).toBe(true);
  });

  it("rejects a long tagline", () => {
    expect(
      updateGeneralSchema.safeParse({ ...base, tagline: "x".repeat(121) })
        .success,
    ).toBe(false);
  });
});

describe("maintenanceSchema", () => {
  it("reads the checkbox", () => {
    expect(
      maintenanceSchema.parse({ academyId: ID, maintenance: "on" }).maintenance,
    ).toBe(true);
    expect(maintenanceSchema.parse({ academyId: ID }).maintenance).toBe(false);
  });
});

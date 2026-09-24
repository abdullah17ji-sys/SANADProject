import { describe, expect, it } from "vitest";
import { isPublicSlug, publicPageMode } from "@/lib/academies/public-page";

describe("isPublicSlug", () => {
  it("accepts valid slugs", () => {
    expect(isPublicSlug("agent-salman")).toBe(true);
    expect(isPublicSlug("abc")).toBe(true);
    expect(isPublicSlug("a1-b2-c3")).toBe(true);
  });

  it("rejects anything the database could never store", () => {
    expect(isPublicSlug("ab")).toBe(false);
    expect(isPublicSlug("a".repeat(41))).toBe(false);
    expect(isPublicSlug("Agent-Salman")).toBe(false);
    expect(isPublicSlug("-abc")).toBe(false);
    expect(isPublicSlug("abc-")).toBe(false);
    expect(isPublicSlug("ab--c")).toBe(false);
    expect(isPublicSlug("ab c")).toBe(false);
    expect(isPublicSlug("أكاديمية")).toBe(false);
    expect(isPublicSlug(undefined)).toBe(false);
  });
});

describe("publicPageMode", () => {
  it("shows a visible academy to everyone", () => {
    expect(publicPageMode({ visible: true, isOwner: false })).toBe("public");
    expect(publicPageMode({ visible: true, isOwner: true })).toBe("public");
  });

  it("lets only the owner preview a hidden academy", () => {
    expect(publicPageMode({ visible: false, isOwner: true })).toBe("preview");
    expect(publicPageMode({ visible: false, isOwner: false })).toBeNull();
  });
});

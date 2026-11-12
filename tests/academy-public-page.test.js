import { describe, expect, it } from "vitest";
import {
  isAcademyStudentJoin,
  isPublicSlug,
  joinAcademyHref,
  publicPageMode,
  showJoinInvite,
} from "@/lib/academies/public-page";
import { safeRedirectPath } from "@/lib/auth/redirect";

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

describe("join from the academy link (FR49)", () => {
  it("sends the visitor to student sign-up and back to this academy", () => {
    expect(joinAcademyHref("agent-salman")).toBe(
      "/join/student?next=%2Fa%2Fagent-salman",
    );
    expect(joinAcademyHref("agent-salman", { onOwnSubdomain: true })).toBe(
      "/join/student?next=%2F",
    );
  });

  it("returns a path the redirect guard accepts unchanged", () => {
    const next = new URL(
      joinAcademyHref("agent-salman"),
      "https://x.test",
    ).searchParams.get("next");
    expect(safeRedirectPath(next, "/dashboard")).toBe("/a/agent-salman");
  });

  it("only invites signed-out visitors to a live, open academy", () => {
    const base = { signedIn: false, mode: "public", maintenance: false };
    expect(showJoinInvite(base)).toBe(true);
    expect(showJoinInvite({ ...base, signedIn: true })).toBe(false);
    expect(showJoinInvite({ ...base, mode: "preview" })).toBe(false);
    expect(showJoinInvite({ ...base, maintenance: true })).toBe(false);
  });
});

describe("isAcademyStudentJoin", () => {
  it("allows joining from an academy subdomain or an academy page", () => {
    expect(isAcademyStudentJoin({ onAcademyHost: true, next: null })).toBe(
      true,
    );
    expect(
      isAcademyStudentJoin({ onAcademyHost: false, next: "/a/agent-salman" }),
    ).toBe(true);
    expect(
      isAcademyStudentJoin({ onAcademyHost: false, next: "/a/agent-salman/" }),
    ).toBe(true);
  });

  it("rejects joining from the main site", () => {
    expect(isAcademyStudentJoin({ onAcademyHost: false, next: null })).toBe(
      false,
    );
    expect(isAcademyStudentJoin({ onAcademyHost: false, next: "/" })).toBe(
      false,
    );
    expect(
      isAcademyStudentJoin({ onAcademyHost: false, next: "/dashboard" }),
    ).toBe(false);
    expect(
      isAcademyStudentJoin({ onAcademyHost: false, next: "/a/Bad--Slug" }),
    ).toBe(false);
  });
});

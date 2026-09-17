import { describe, it, expect } from "vitest";
import { safeRedirectPath } from "@/lib/auth/redirect";

describe("open-redirect protection", () => {
  it("allows same-origin paths", () => {
    expect(safeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(safeRedirectPath("/courses?page=2")).toBe("/courses?page=2");
    expect(safeRedirectPath("/a#section")).toBe("/a#section");
  });

  it("blocks off-site destinations", () => {
    // Built from char codes: a literal backslash in source is easy to lose to
    // an escaping layer, which would silently turn this into a passing no-op.
    const BS = String.fromCharCode(92);
    const TAB = String.fromCharCode(9);
    const attacks = [
      "//evil.com",
      "///evil.com",
      "////evil.com",
      "https://evil.com",
      "http://evil.com",
      "//evil.com/path",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      BS + BS + "evil.com",
      "/" + BS + "evil.com",
      "/" + BS + BS + "evil.com",
      "https:/" + BS + "evil.com",
      "/" + TAB + "evil",
      " //evil.com",
    ];
    for (const attack of attacks) {
      expect(safeRedirectPath(attack), attack).toBe("/");
    }
  });

  it("blocks non-string and empty input", () => {
    for (const bad of [null, undefined, 42, {}, [], ""]) {
      expect(safeRedirectPath(bad)).toBe("/");
    }
  });

  it("never bounces back to an auth page (which would loop)", () => {
    expect(safeRedirectPath("/login")).toBe("/");
    expect(safeRedirectPath("/register")).toBe("/");
    expect(safeRedirectPath("/onboarding")).toBe("/");
    expect(safeRedirectPath("/join/student")).toBe("/");
    expect(safeRedirectPath("/join/instructor")).toBe("/");
  });

  it("honours a custom fallback", () => {
    expect(safeRedirectPath("https://evil.com", "/home")).toBe("/home");
  });
});

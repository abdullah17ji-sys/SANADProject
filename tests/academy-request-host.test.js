import { describe, it, expect } from "vitest";
import { requestHost, slugFromHost } from "@/lib/academies/url";

const h = (entries) => new Headers(entries);

describe("requestHost", () => {
  it("prefers x-forwarded-host (Next.js keeps it on a Server Action's redirect fetch)", () => {
    // The internal fetch's Host is the server's own origin; the visitor's host is forwarded.
    const headers = h({
      host: "localhost:3000",
      "x-forwarded-host": "almajd.localhost:3000",
    });
    expect(requestHost(headers)).toBe("almajd.localhost:3000");
    expect(slugFromHost(requestHost(headers), "localhost:3000")).toBe("almajd");
  });

  it("takes the first of several forwarded hosts and falls back to Host", () => {
    expect(
      requestHost(h({ "x-forwarded-host": "a.example.com, proxy.internal" })),
    ).toBe("a.example.com");
    expect(requestHost(h({ host: "localhost:3000" }))).toBe("localhost:3000");
  });
});

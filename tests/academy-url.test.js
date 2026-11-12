import { describe, it, expect } from "vitest";
import {
  academyLabel,
  academyUrl,
  siteRoot,
  slugFromHost,
} from "@/lib/academies/url";

describe("academy urls", () => {
  it("builds subdomain labels and links", () => {
    expect(academyLabel("academytest", "sanad.app")).toBe(
      "academytest.sanad.app",
    );
    expect(academyUrl("academytest", "sanad.app")).toBe(
      "https://academytest.sanad.app",
    );
    expect(academyUrl("demo", "localhost:3000")).toBe(
      "http://demo.localhost:3000",
    );
  });

  it("falls back to /a/<slug> without a root domain", () => {
    expect(academyLabel("demo", "")).toBe("/a/demo");
    expect(academyUrl("demo", "")).toBe("/a/demo");
  });

  it("reads the slug from the host", () => {
    expect(slugFromHost("academytest.sanad.app", "sanad.app")).toBe(
      "academytest",
    );
    expect(slugFromHost("Demo.localhost:3000", "localhost:3000")).toBe("demo");
  });

  it("ignores the root, reserved names, nested and foreign hosts", () => {
    expect(slugFromHost("sanad.app", "sanad.app")).toBeNull();
    expect(slugFromHost("www.sanad.app", "sanad.app")).toBeNull();
    expect(slugFromHost("a.b.sanad.app", "sanad.app")).toBeNull();
    expect(slugFromHost("demo.other.com", "sanad.app")).toBeNull();
    expect(slugFromHost("demo.sanad.app", "")).toBeNull();
  });
});

describe("any port", () => {
  it("matches academy hosts by name, whatever the port", () => {
    expect(slugFromHost("almajd.localhost:6060", "localhost:3000")).toBe(
      "almajd",
    );
    expect(slugFromHost("almajd.localhost:6060", "localhost")).toBe("almajd");
    expect(slugFromHost("localhost:6060", "localhost:3000")).toBeNull();
  });

  it("builds links on the port the visitor is using", () => {
    expect(siteRoot("localhost:6060", "localhost:3000")).toBe("localhost:6060");
    expect(siteRoot("almajd.localhost:6060", "localhost")).toBe(
      "localhost:6060",
    );
    expect(siteRoot("sanad.app", "sanad.app")).toBe("sanad.app");
    expect(siteRoot("evil.test:6060", "localhost:3000")).toBe("localhost:3000");
    expect(
      academyUrl("almajd", siteRoot("localhost:6060", "localhost:3000")),
    ).toBe("http://almajd.localhost:6060");
  });
});

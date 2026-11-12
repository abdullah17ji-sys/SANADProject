import { describe, it, expect } from "vitest";
import {
  normalizeEmail,
  isValidEmail,
  normalizeSaudiPhone,
  isValidSaudiPhone,
  normalizeContact,
  contactKey,
  maskContact,
  toAsciiDigits,
} from "@/lib/auth/contact";

describe("email validation", () => {
  it("accepts ordinary addresses", () => {
    expect(normalizeEmail("user@example.com")).toBe("user@example.com");
    expect(normalizeEmail("first.last+tag@sub.example.co.uk")).toBe(
      "first.last+tag@sub.example.co.uk",
    );
  });

  it("normalises case and surrounding whitespace so they cannot fork an account", () => {
    expect(normalizeEmail("  User@Example.COM  ")).toBe("user@example.com");
    expect(normalizeEmail("USER@EXAMPLE.COM")).toBe(
      normalizeEmail("user@example.com"),
    );
  });

  it("rejects malformed addresses", () => {
    for (const bad of [
      "no-at-sign",
      "a@b",
      "@example.com",
      "user@",
      "user@@example.com",
      "user name@example.com",
      "user@example",
      "double..dot@example.com",
      "",
      null,
      undefined,
      12345,
    ]) {
      expect(isValidEmail(bad), String(bad)).toBe(false);
    }
  });

  it("rejects over-long input", () => {
    expect(isValidEmail("a".repeat(65) + "@example.com")).toBe(false);
    expect(isValidEmail("a".repeat(250) + "@example.com")).toBe(false);
  });
});

describe("Saudi phone normalisation", () => {
  const CANONICAL = "+966512345678";

  it("maps every accepted local form onto one canonical identity", () => {
    for (const input of [
      "0512345678",
      "512345678",
      "+966512345678",
      "966512345678",
      "00966512345678",
      "+966 51 234 5678",
      "05 12-345-678",
      "(05) 1234 5678",
      "9660512345678",
    ]) {
      expect(normalizeSaudiPhone(input), input).toBe(CANONICAL);
    }
  });

  it("converts Arabic-Indic digits (the app is Arabic-first)", () => {
    expect(normalizeSaudiPhone("٠٥١٢٣٤٥٦٧٨")).toBe(CANONICAL);
    expect(normalizeSaudiPhone("۰۵۱۲۳۴۵۶۷۸")).toBe(CANONICAL);
    expect(toAsciiDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
  });

  it("is idempotent", () => {
    expect(normalizeSaudiPhone(normalizeSaudiPhone("0512345678"))).toBe(
      CANONICAL,
    );
  });

  it("rejects non-Saudi and non-mobile numbers", () => {
    for (const bad of [
      "+15551234567",
      "+971512345678",
      "0412345678",
      "0112345678",
      "05123456789",
      "051234567",
      "abcdefghij",
      "+966",
      "",
      null,
      undefined,
    ]) {
      expect(isValidSaudiPhone(bad), String(bad)).toBe(false);
    }
  });
});

describe("normalizeContact", () => {
  it("rejects unknown channels", () => {
    expect(normalizeContact("user@example.com", "sms")).toBeNull();
    expect(normalizeContact("user@example.com", "carrier-pigeon")).toBeNull();
  });

  it("produces identical keys for equivalent contacts", () => {
    const a = normalizeContact("0512345678", "whatsapp");
    const b = normalizeContact("+966 512 345 678", "whatsapp");
    expect(contactKey(a)).toBe(contactKey(b));

    const c = normalizeContact("User@Example.com", "email");
    const d = normalizeContact("user@example.com", "email");
    expect(contactKey(c)).toBe(contactKey(d));
  });

  it("keeps email and phone keys distinct", () => {
    const email = normalizeContact("user@example.com", "email");
    const phone = normalizeContact("0512345678", "whatsapp");
    expect(contactKey(email)).not.toBe(contactKey(phone));
  });
});

describe("maskContact", () => {
  it("never reveals the full contact", () => {
    const email = normalizeContact("ahmed@example.com", "email");
    const masked = maskContact(email);
    expect(masked).not.toContain("ahmed@");
    expect(masked).toContain("@example.com");

    const phone = normalizeContact("0512345678", "whatsapp");
    expect(maskContact(phone)).not.toContain("12345678");
  });
});

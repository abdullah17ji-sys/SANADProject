import { describe, expect, it } from "vitest";
import { aiBadge, hasPendingAi } from "@/lib/courses/material-ai";

const ai = (status, extra = {}) => ({
  enabled: true,
  status,
  error: null,
  progress: null,
  ...extra,
});

describe("aiBadge (instructor material list, FR72)", () => {
  it("shows AI off whenever the switch is off, whatever the last status", () => {
    expect(aiBadge({ ...ai("ready"), enabled: false })).toEqual({
      label: "disabled",
      tone: "neutral",
      busy: false,
      percent: null,
      canRetry: false,
    });
  });

  it("queued and processing are busy; processing shows page progress", () => {
    expect(aiBadge(ai("queued"))).toMatchObject({
      label: "queued",
      busy: true,
      percent: null,
    });
    expect(
      aiBadge(
        ai("processing", { progress: { pagesDone: 12, pagesTotal: 40 } }),
      ),
    ).toMatchObject({
      label: "processing",
      tone: "info",
      busy: true,
      percent: 30,
    });
    expect(
      aiBadge(
        ai("processing", { progress: { pagesDone: 0, pagesTotal: null } }),
      ).percent,
    ).toBeNull();
  });

  it("ready is success", () => {
    expect(aiBadge(ai("ready"))).toMatchObject({
      label: "ready",
      tone: "success",
      busy: false,
    });
  });

  it("only failed materials can be retried", () => {
    expect(aiBadge(ai("failed"))).toMatchObject({
      label: "failed",
      tone: "danger",
      canRetry: true,
    });
    expect(aiBadge(ai("needs_ocr"))).toMatchObject({
      label: "needsOcr",
      tone: "warning",
      canRetry: false,
    });
    expect(aiBadge(ai("unsupported")).canRetry).toBe(false);
  });

  it("a queued material whose last attempt failed is paused and can be retried", () => {
    expect(aiBadge(ai("queued", { error: "embedding_failed" }))).toMatchObject({
      label: "paused",
      tone: "warning",
      busy: false,
      canRetry: true,
    });
  });

  it("explains an Office file renamed to .pdf separately from unsupported types", () => {
    expect(aiBadge(ai("unsupported", { error: "not_pdf" })).label).toBe(
      "notPdf",
    );
    expect(aiBadge(ai("unsupported", { error: "no_extractor" })).label).toBe(
      "unsupported",
    );
  });

  it("falls back to queued for an unknown status", () => {
    expect(aiBadge(ai("something-new")).label).toBe("queued");
  });
});

describe("hasPendingAi", () => {
  it("is true while an enabled material is queued or processing", () => {
    expect(hasPendingAi([{ ai: ai("ready") }, { ai: ai("processing") }])).toBe(
      true,
    );
    expect(hasPendingAi([{ ai: ai("queued") }])).toBe(true);
  });
  it("ignores switched-off materials and finished ones", () => {
    expect(
      hasPendingAi([
        { ai: { ...ai("queued"), enabled: false } },
        { ai: ai("failed") },
      ]),
    ).toBe(false);
    expect(hasPendingAi([])).toBe(false);
    expect(hasPendingAi([{}])).toBe(false);
  });
});

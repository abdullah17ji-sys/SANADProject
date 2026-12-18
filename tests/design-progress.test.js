import { describe, expect, it } from "vitest";
import { clampPercent, segmentStates } from "@/lib/design/progress";

describe("clampPercent", () => {
  it("rounds to a whole percent", () => {
    expect(clampPercent(42.4)).toBe(42);
    expect(clampPercent(42.5)).toBe(43);
  });

  it("clamps to 0..100", () => {
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(Infinity)).toBe(100);
  });

  it("treats missing or non-numeric values as 0", () => {
    expect(clampPercent(undefined)).toBe(0);
    expect(clampPercent(null)).toBe(0);
    expect(clampPercent("abc")).toBe(0);
    expect(clampPercent(Number.NaN)).toBe(0);
  });

  it("accepts numeric strings", () => {
    expect(clampPercent("60")).toBe(60);
  });
});

describe("segmentStates", () => {
  it("marks the first `done` segments done and the rest todo", () => {
    expect(segmentStates({ total: 4, done: 2 })).toEqual([
      "done",
      "done",
      "todo",
      "todo",
    ]);
  });

  it("marks the current segment, which wins over done", () => {
    expect(segmentStates({ total: 5, done: 2, current: 2 })).toEqual([
      "done",
      "done",
      "current",
      "todo",
      "todo",
    ]);
    expect(segmentStates({ total: 3, done: 3, current: 0 })).toEqual([
      "current",
      "done",
      "done",
    ]);
  });

  it("accepts a list of done indexes, for answers out of order", () => {
    expect(segmentStates({ total: 4, done: [0, 3], current: 1 })).toEqual([
      "done",
      "current",
      "todo",
      "done",
    ]);
  });

  it("ignores a current index outside the range", () => {
    expect(segmentStates({ total: 2, done: 0, current: 5 })).toEqual([
      "todo",
      "todo",
    ]);
  });

  it("returns no segments for a missing or invalid total", () => {
    expect(segmentStates({ total: 0 })).toEqual([]);
    expect(segmentStates({ total: -3 })).toEqual([]);
    expect(segmentStates({})).toEqual([]);
  });

  it("caps done at total and floors fractional input", () => {
    expect(segmentStates({ total: 2.9, done: 7 })).toEqual(["done", "done"]);
    expect(segmentStates({ total: 3, done: 1.9 })).toEqual([
      "done",
      "todo",
      "todo",
    ]);
  });

  it("returns no segments for an infinite total and caps huge ones", () => {
    expect(segmentStates({ total: Infinity })).toEqual([]);
    expect(segmentStates({ total: 1e9 })).toHaveLength(100);
  });

  it("tolerates a null argument", () => {
    expect(segmentStates(null)).toEqual([]);
  });

  it("ignores done indexes outside the range and duplicates", () => {
    expect(segmentStates({ total: 2, done: [1, 1, 9, -1] })).toEqual([
      "todo",
      "done",
    ]);
  });

  it("only matches a whole-number current", () => {
    expect(segmentStates({ total: 3, current: "1" })).toEqual([
      "todo",
      "current",
      "todo",
    ]);
    expect(segmentStates({ total: 3, current: 1.5 })).toEqual([
      "todo",
      "todo",
      "todo",
    ]);
  });
});

describe("clampPercent edges", () => {
  it("clamps negative infinity to 0", () => {
    expect(clampPercent(-Infinity)).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import {
  materialListItems,
  moveMaterialIds,
} from "@/lib/courses/material-list";

describe("material ordering shared by drag and arrow controls", () => {
  it("moves in both directions and submits every ID without mutating the input", () => {
    const ids = ["a", "b", "c", "d"];
    expect(moveMaterialIds(ids, "a", "c")).toEqual(["b", "c", "a", "d"]);
    expect(moveMaterialIds(ids, "d", "b")).toEqual(["a", "d", "b", "c"]);
    expect(moveMaterialIds(ids, "b", "c")).toEqual(["a", "c", "b", "d"]);
    expect(ids).toEqual(["a", "b", "c", "d"]);
  });

  it("ignores self drops and unknown IDs", () => {
    const ids = ["a", "b"];
    expect(moveMaterialIds(ids, "a", "a")).toBe(ids);
    expect(moveMaterialIds(ids, "missing", "b")).toBe(ids);
    expect(moveMaterialIds(ids, "a", "missing")).toBe(ids);
  });
});

describe("fresh material props and optimistic ordering", () => {
  const original = [
    {
      id: "a",
      title: "Lesson",
      url: "old",
      type: "pdf",
      sizeBytes: 10,
      mimeType: "application/pdf",
    },
    { id: "b" },
  ];
  const optimistic = { source: original, ids: ["b", "a"] };

  it("keeps the optimistic order during local renders without copying metadata", () => {
    const items = materialListItems(original, optimistic);
    expect(items.map((item) => item.id)).toEqual(["b", "a"]);
    expect(items[1]).toBe(original[0]);
  });

  it("uses refreshed replacement metadata even with identical IDs and order", () => {
    const refreshed = [
      {
        ...original[0],
        title: "Updated",
        url: "replacement",
        type: "video",
        sizeBytes: 50,
        mimeType: "video/mp4",
      },
      original[1],
    ];
    expect(materialListItems(refreshed, optimistic)).toBe(refreshed);
  });

  it("restores the server order when optimism is cleared after failure", () => {
    expect(materialListItems(original, null)).toBe(original);
    const authoritative = [original[1], original[0]];
    expect(materialListItems(authoritative, optimistic)).toBe(authoritative);
  });

  it("accepts refreshed additions and deletions", () => {
    const refreshed = [original[1], { id: "new" }];
    expect(materialListItems(refreshed, optimistic)).toBe(refreshed);
  });
});

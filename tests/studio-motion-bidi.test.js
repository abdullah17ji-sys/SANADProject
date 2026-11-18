import { describe, expect, it } from "vitest";
import { splitWordsForMotion } from "../src/studio-video/lib/bidi.js";

describe("splitWordsForMotion", () => {
  it("keeps consecutive Latin words together in RTL text", () => {
    expect(splitWordsForMotion("خريطة بناء REST API جاهزة", true)).toEqual(["خريطة", "بناء", "REST API", "جاهزة"]);
  });

  it("splits every word in LTR text", () => {
    expect(splitWordsForMotion("Build a REST API", false)).toEqual(["Build", "a", "REST", "API"]);
  });

  it("does not merge across Arabic words", () => {
    expect(splitWordsForMotion("مع Node.js و Express", true)).toEqual(["مع", "Node.js", "و", "Express"]);
  });
});

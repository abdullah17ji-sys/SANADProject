import { describe, expect, it } from "vitest";
import {
  COVER_OUTPUT,
  COVER_ZOOM,
  LOGO_OUTPUT_SIZE,
  LOGO_ZOOM,
  clampCoverOffset,
  clampZoom,
  placeCover,
  placeLogo,
} from "@/lib/academies/logo-canvas";

const origin = { x: 0, y: 0 };

describe("placeLogo", () => {
  it("fits a wide image inside the square at zoom 1, centered", () => {
    expect(
      placeLogo({
        imageWidth: 1000,
        imageHeight: 500,
        size: 512,
        zoom: 1,
        offset: origin,
      }),
    ).toEqual({
      x: 0,
      y: 128,
      width: 512,
      height: 256,
    });
  });

  it("fits a tall image inside the square at zoom 1, centered", () => {
    expect(
      placeLogo({
        imageWidth: 200,
        imageHeight: 400,
        size: 512,
        zoom: 1,
        offset: origin,
      }),
    ).toEqual({
      x: 128,
      y: 0,
      width: 256,
      height: 512,
    });
  });

  it("scales around the center when zoomed", () => {
    const p = placeLogo({
      imageWidth: 100,
      imageHeight: 100,
      size: 512,
      zoom: 0.5,
      offset: origin,
    });
    expect(p).toEqual({ x: 128, y: 128, width: 256, height: 256 });
    const big = placeLogo({
      imageWidth: 100,
      imageHeight: 100,
      size: 512,
      zoom: 2,
      offset: origin,
    });
    expect(big).toEqual({ x: -256, y: -256, width: 1024, height: 1024 });
  });

  it("applies the pan offset in export pixels", () => {
    const p = placeLogo({
      imageWidth: 100,
      imageHeight: 100,
      size: 512,
      zoom: 1,
      offset: { x: 40, y: -20 },
    });
    expect(p).toMatchObject({ x: 40, y: -20 });
  });

  it("scales the offset for a smaller preview so it matches the export", () => {
    const size = LOGO_OUTPUT_SIZE / 2;
    const p = placeLogo({
      imageWidth: 100,
      imageHeight: 100,
      size,
      zoom: 1,
      offset: { x: 40, y: 40 },
    });
    expect(p).toEqual({ x: 20, y: 20, width: size, height: size });
  });
});

describe("clampZoom", () => {
  it("keeps zoom inside the allowed range", () => {
    expect(clampZoom(0)).toBe(LOGO_ZOOM.min);
    expect(clampZoom(10)).toBe(LOGO_ZOOM.max);
    expect(clampZoom(1.5)).toBe(1.5);
  });
});

describe("clampZoom with a range", () => {
  it("uses the given range instead of the logo's", () => {
    expect(clampZoom(0.5, COVER_ZOOM)).toBe(COVER_ZOOM.min);
    expect(clampZoom(10, COVER_ZOOM)).toBe(COVER_ZOOM.max);
  });
});

describe("placeCover", () => {
  const W = COVER_OUTPUT.width;
  const H = COVER_OUTPUT.height;

  it("fills the whole frame at zoom 1 (cover, not contain), centered", () => {
    // 1000×1000 image into 1600×400: width decides, scale 1.6 -> 1600×1600
    expect(
      placeCover({
        imageWidth: 1000,
        imageHeight: 1000,
        width: W,
        height: H,
        zoom: 1,
        offset: origin,
      }),
    ).toEqual({
      x: 0,
      y: -600,
      width: 1600,
      height: 1600,
    });
    // very wide image: height decides
    expect(
      placeCover({
        imageWidth: 4000,
        imageHeight: 500,
        width: W,
        height: H,
        zoom: 1,
        offset: origin,
      }),
    ).toEqual({
      x: -800,
      y: 0,
      width: 3200,
      height: 400,
    });
  });

  it("never lets the image leave a gap: the pan is clamped to the edges", () => {
    const p = placeCover({
      imageWidth: 1000,
      imageHeight: 1000,
      width: W,
      height: H,
      zoom: 1,
      offset: { x: 500, y: 9999 },
    });
    expect(p).toEqual({ x: 0, y: 0, width: 1600, height: 1600 });
    const q = placeCover({
      imageWidth: 1000,
      imageHeight: 1000,
      width: W,
      height: H,
      zoom: 1,
      offset: { x: 0, y: -9999 },
    });
    expect(q.y).toBe(-1200);
  });

  it("scales the (clamped) offset for a smaller preview so it matches the export", () => {
    const p = placeCover({
      imageWidth: 1000,
      imageHeight: 1000,
      width: W / 4,
      height: H / 4,
      zoom: 1,
      offset: { x: 0, y: 200 },
    });
    expect(p).toEqual({ x: 0, y: -100, width: 400, height: 400 });
  });
});

describe("clampCoverOffset", () => {
  it("returns the offset the export will really use", () => {
    expect(
      clampCoverOffset({
        imageWidth: 1000,
        imageHeight: 1000,
        zoom: 1,
        offset: { x: 50, y: 700 },
      }),
    ).toEqual({
      x: 0,
      y: 600,
    });
    // zoom 2 -> 3200×3200: can pan 800 sideways
    expect(
      clampCoverOffset({
        imageWidth: 1000,
        imageHeight: 1000,
        zoom: 2,
        offset: { x: -900, y: 0 },
      }),
    ).toEqual({
      x: -800,
      y: 0,
    });
  });
});

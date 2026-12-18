import { describe, expect, it } from "vitest";
import { contrastRatio, darkVars, lightVars } from "@/lib/design/tokens";
import { GOLD, ON_GREEN, portalBarColor } from "@/lib/design/portal-color";

describe("portalBarColor", () => {
  it("checks against the real on-green token in both themes", () => {
    expect(lightVars["--on-green"]).toBe(ON_GREEN);
    expect(darkVars["--on-green"]).toBe(ON_GREEN);
  });

  it("keeps a brand colour that carries white and on-green text at 4.5:1", () => {
    expect(portalBarColor("#1A237E")).toBe("#1a237e");
    expect(portalBarColor("12543e")).toBe("#12543e");
  });

  it("falls back (null) when white passes but on-green text does not", () => {
    // Precondition: this green is fine for white text and too light for #dbf0e6.
    expect(contrastRatio("#2e7d32", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#2e7d32", ON_GREEN)).toBeLessThan(4.5);
    expect(portalBarColor("#2e7d32")).toBeNull();
  });

  it("falls back when the gold active pill would sit below 3:1 on it", () => {
    // Text passes on this common brand blue, but the gold pill barely stands out.
    expect(contrastRatio("#1565c0", ON_GREEN)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#1565c0", GOLD)).toBeLessThan(3);
    expect(portalBarColor("#1565c0")).toBeNull();
  });

  it("falls back for light colours", () => {
    expect(portalBarColor("#ec9027")).toBeNull();
    expect(portalBarColor("#ffffff")).toBeNull();
  });

  it.each([null, undefined, "", "red", "#fff", "#12543e00", "javascript:x"])(
    "falls back for invalid input %s",
    (value) => {
      expect(portalBarColor(value)).toBeNull();
    },
  );

  it("never keeps a colour that fails any bar pair, across the colour cube", () => {
    const hex2 = (v) => v.toString(16).padStart(2, "0");
    let kept = 0;
    for (let r = 0; r < 256; r += 0x11)
      for (let g = 0; g < 256; g += 0x11)
        for (let b = 0; b < 256; b += 0x11) {
          const out = portalBarColor(`#${hex2(r)}${hex2(g)}${hex2(b)}`);
          if (!out) continue;
          kept += 1;
          expect(contrastRatio(out, "#ffffff")).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(out, ON_GREEN)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(out, GOLD)).toBeGreaterThanOrEqual(3);
        }
    // The gate keeps a real range of brand colours, not none.
    expect(kept).toBeGreaterThan(100);
  });
});

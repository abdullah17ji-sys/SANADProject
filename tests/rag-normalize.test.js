import { describe, it, expect } from "vitest";
import {
  cleanText,
  toSearchText,
  toQueryText,
  detectLanguage,
} from "@/lib/ai/rag/normalize";

describe("cleanText (content shown to students)", () => {
  it("folds Arabic presentation forms to base letters (NFKC)", () => {
    // "ﻣﺮﺣﺒﺎ" written with presentation forms U+FE70-U+FEFF
    expect(cleanText("ﻣﺮﺣﺒﺎ")).toBe("مرحبا");
    // lam-alef ligature U+FEFB
    expect(cleanText("ﻻ")).toBe("لا");
  });

  it("strips tatweel and invisible bidi / zero-width characters", () => {
    expect(cleanText("الـــعـلـم‏​")).toBe("العلم");
  });

  it("keeps diacritics, case and punctuation", () => {
    expect(cleanText("  Hello,  World!  \n\n\n\n  عِلْمٌ.  ")).toBe(
      "Hello, World!\n\nعِلْمٌ.",
    );
  });

  it("handles null / undefined", () => {
    expect(cleanText(undefined)).toBe("");
    expect(cleanText(null)).toBe("");
  });
});

describe("toSearchText (one normalizer for chunks AND queries)", () => {
  it("removes diacritics and unifies hamza / alef / yeh / teh marbuta", () => {
    expect(toSearchText("أَحْمَد")).toBe("احمد");
    expect(toSearchText("إسلام آمن")).toBe("اسلام امن");
    expect(toSearchText("مستشفى")).toBe("مستشفي");
    expect(toSearchText("مدرسة")).toBe("مدرسه");
    expect(toSearchText("مسؤول")).toBe("مسوول");
    expect(toSearchText("قائمة")).toBe("قايمه");
  });

  it("converts Arabic-Indic and Persian digits to ASCII", () => {
    expect(toSearchText("الفصل ٣ صفحة ۱۲")).toBe("فصل 3 صفحه 12");
  });

  it("lower-cases English and turns punctuation into spaces", () => {
    expect(toSearchText("Photosynthesis: the ATP-cycle!")).toBe(
      "photosynthesis the atp cycle",
    );
  });

  it("strips the definite article and attached prepositions, but keeps short words whole", () => {
    expect(toSearchText("الخلية والخلايا بالطاقة للطالب")).toBe(
      "خليه خلايا طاقه طالب",
    );
    expect(toSearchText("الى")).toBe("الي");
  });

  it("makes a diacritized question match an undiacritized passage", () => {
    const passage = toSearchText("تتكون الخلية من النواة والسيتوبلازم");
    const query = toSearchText("مِمَّ تَتَكَوَّنُ الْخَلِيَّةُ؟");
    for (const token of ["تتكون", "خليه"]) {
      expect(passage.split(" ")).toContain(token);
      expect(query.split(" ")).toContain(token);
    }
  });

  it("folds presentation forms through the same path", () => {
    expect(toSearchText("ﻣﺮﺣﺒﺎ")).toBe("مرحبا");
  });
});

describe("toQueryText", () => {
  it("drops question words and fillers in both languages", () => {
    expect(toQueryText("What is the role of mitochondria?")).toBe(
      "role mitochondria",
    );
    expect(toQueryText("ما هو دور الميتوكوندريا؟")).toBe("دور ميتوكوندريا");
  });

  it("falls back to the full folded text when everything is a stopword", () => {
    expect(toQueryText("what is this")).toBe("what is this");
  });
});

describe("detectLanguage", () => {
  it.each([
    ["The cell is the basic unit of life.", "en"],
    ["الخلية هي الوحدة الأساسية للحياة", "ar"],
    ["الخلية cell هي unit الأساسية", "mixed"],
    ["12345 ...", "en"],
  ])("%s -> %s", (text, lang) => {
    expect(detectLanguage(text)).toBe(lang);
  });
});

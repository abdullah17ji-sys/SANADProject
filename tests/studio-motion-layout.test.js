import { describe, expect, it } from "vitest";
import {
  boxExit,
  cueFrames,
  evenCues,
  layoutDiagram,
  orderDiagramNodes,
  timelineLayout,
} from "../src/studio-video/lib/layout.js";
import {
  charWidthEm,
  countLines,
  fitFontSize,
  measureTextEm,
  truncateText,
} from "../src/studio-video/lib/text-fit.js";
import {
  codeFontSize,
  lineOffsets,
  sliceTokens,
  tokenizeCode,
  tokenizeLine,
} from "../src/studio-video/lib/code.js";
import {
  alpha,
  contrastRatio,
  mix,
  readableOn,
} from "../src/studio-video/lib/color.js";
import {
  decimalsOf,
  effectiveSceneType,
  formatNumber,
  sceneItems,
  statParts,
} from "../src/studio-video/lib/scene-utils.js";
import {
  enterStyle,
  typewriterSlice,
  zoomScale,
} from "../src/studio-video/lib/motion.js";
import { normalizeVideoProps } from "../src/studio-video/lib/props.js";
import { buildTheme } from "../src/studio-video/theme.js";
import {
  resolveIconName,
  SUPPORTED_ICON_NAMES,
} from "../src/studio-video/icons.js";
import { videoLabels } from "../src/studio-video/labels.js";
import { sampleVideoProps } from "../src/studio-video/fixtures/sample-props.js";

const inside = (p, w, h) =>
  p.x - p.w / 2 >= -0.5 &&
  p.x + p.w / 2 <= w + 0.5 &&
  p.y - p.h / 2 >= -0.5 &&
  p.y + p.h / 2 <= h + 0.5;
const overlaps = (a, b) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 &&
  Math.abs(a.y - b.y) < (a.h + b.h) / 2;
const nodes = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `n${i + 1}`,
    label: `Node ${i + 1}`,
  }));
const chain = (n) =>
  Array.from({ length: n - 1 }, (_, i) => ({
    from: `n${i + 1}`,
    to: `n${i + 2}`,
    label: "",
  }));

describe("diagram layout", () => {
  for (const layout of ["horizontal", "vertical", "radial"]) {
    for (const n of [2, 3, 4, 5, 6, 8]) {
      it(`${layout} with ${n} nodes stays inside the canvas without overlaps`, () => {
        const out = layoutDiagram(
          { layout, nodes: nodes(n), edges: chain(n) },
          { width: 1620, height: 560 },
        );
        expect(out.nodes).toHaveLength(n);
        for (const p of out.nodes) expect(inside(p, 1620, 560)).toBe(true);
        for (let i = 0; i < n; i += 1)
          for (let j = i + 1; j < n; j += 1)
            expect(overlaps(out.nodes[i], out.nodes[j])).toBe(false);
        expect(out.edges).toHaveLength(n - 1);
      });
    }
  }

  it("orders nodes topologically and keeps input order for ties", () => {
    const ordered = orderDiagramNodes(nodes(3), [{ from: "n3", to: "n1" }]);
    expect(ordered.map((n) => n.id)).toEqual(["n2", "n3", "n1"]);
    // Cycles do not lose nodes.
    const cyc = orderDiagramNodes(nodes(2), [
      { from: "n1", to: "n2" },
      { from: "n2", to: "n1" },
    ]);
    expect(cyc.map((n) => n.id).sort()).toEqual(["n1", "n2"]);
  });

  it("mirrors horizontal flow in RTL", () => {
    const ltr = layoutDiagram(
      { layout: "horizontal", nodes: nodes(3), edges: chain(3) },
      { width: 1000, height: 400 },
    );
    const rtl = layoutDiagram(
      { layout: "horizontal", nodes: nodes(3), edges: chain(3) },
      { width: 1000, height: 400, rtl: true },
    );
    expect(ltr.nodes[0].x).toBeLessThan(ltr.nodes[2].x);
    expect(rtl.nodes[0].x).toBeGreaterThan(rtl.nodes[2].x);
    expect(rtl.nodes[0].x).toBeCloseTo(1000 - ltr.nodes[0].x, 1);
  });

  it("puts the most connected node in the middle of a radial layout", () => {
    const out = layoutDiagram(
      {
        layout: "radial",
        nodes: nodes(5),
        edges: [
          { from: "n3", to: "n1" },
          { from: "n3", to: "n2" },
          { from: "n3", to: "n4" },
          { from: "n3", to: "n5" },
        ],
      },
      { width: 1600, height: 600 },
    );
    expect(out.nodes[0].id).toBe("n3");
    expect(out.nodes[0].x).toBe(800);
    expect(out.nodes[0].y).toBe(300);
  });

  it("drops invalid edges and duplicate nodes, curves bidirectional edges", () => {
    const out = layoutDiagram({
      layout: "horizontal",
      nodes: [...nodes(2), { id: "n1", label: "dup" }],
      edges: [
        { from: "n1", to: "n2" },
        { from: "n2", to: "n1" },
        { from: "n1", to: "missing" },
        { from: "n1", to: "n1" },
      ],
    });
    expect(out.nodes).toHaveLength(2);
    expect(out.edges).toHaveLength(2);
    expect(out.edges.every((e) => e.path.includes(" Q "))).toBe(true);
  });

  it("starts and ends edges on node borders, not centers", () => {
    const out = layoutDiagram(
      { layout: "horizontal", nodes: nodes(2), edges: chain(2) },
      { width: 1000, height: 400 },
    );
    const [a, b] = out.nodes;
    const [e] = out.edges;
    expect(e.start.x).toBeGreaterThan(a.x + a.w / 2 - 1);
    expect(e.end.x).toBeLessThan(b.x - b.w / 2 + 1);
    expect(e.order).toBe(1);
  });

  it("places horizontal edge labels above the gap, clear of the nodes", () => {
    const out = layoutDiagram(
      {
        layout: "horizontal",
        nodes: nodes(4),
        edges: chain(4).map((e) => ({ ...e, label: "IP address" })),
      },
      { width: 1620, height: 560 },
    );
    for (const e of out.edges) {
      const a = out.nodes.find((n) => n.id === e.from);
      expect(e.labelAt.y).toBeLessThan(a.y - a.h / 2);
      expect(e.labelMaxWidth).toBeGreaterThanOrEqual(160);
    }
  });

  it("boxExit finds the border point", () => {
    expect(boxExit(0, 0, 100, 50, 1, 0)).toEqual({ x: 50, y: 0 });
    expect(boxExit(0, 0, 100, 50, 0, -1)).toEqual({ x: 0, y: -25 });
    expect(boxExit(0, 0, 100, 50, 0, 0)).toEqual({ x: 0, y: 0 });
  });

  it("handles empty diagrams", () => {
    expect(layoutDiagram(undefined).nodes).toEqual([]);
  });
});

describe("cues", () => {
  it("spreads evenly", () => {
    expect(evenCues(3, 10, 30)).toEqual([10, 20, 30]);
    expect(evenCues(1, 10, 30)).toEqual([10]);
    expect(evenCues(0, 10, 30)).toEqual([]);
  });

  it("syncs items to the narration words when they are spoken", () => {
    const words = [
      { text: "First,", startMs: 0 },
      { text: "caching", startMs: 1000 },
      { text: "then", startMs: 2000 },
      { text: "indexes.", startMs: 3000 },
    ];
    const cues = cueFrames(["Caching layers", "Database indexes"], words, {
      fps: 30,
      audioFrom: 12,
      start: 10,
      end: 200,
    });
    expect(cues).toEqual([12 + 30 - 6, 12 + 90 - 6]);
  });

  it("matches Arabic words with and without the definite article", () => {
    const words = [
      { text: "نبدأ", startMs: 0 },
      { text: "بالخوارزميات", startMs: 500 },
      { text: "ثم", startMs: 1000 },
      { text: "البيانات", startMs: 2000 },
    ];
    const cues = cueFrames(["خوارزميات", "بيانات"], words, {
      fps: 30,
      audioFrom: 0,
      start: 0,
      end: 300,
    });
    expect(cues[1]).toBe(60 - 6);
  });

  it("is strictly increasing even when the span is too short", () => {
    const cues = cueFrames(["a", "b", "c", "d"], [], {
      fps: 30,
      start: 50,
      end: 52,
      minGap: 8,
    });
    for (let i = 1; i < cues.length; i += 1)
      expect(cues[i] - cues[i - 1]).toBeGreaterThanOrEqual(8);
  });

  it("keeps cues inside [start, end] when there is room", () => {
    const words = [{ text: "zzz", startMs: 99999 }];
    const cues = cueFrames(["zzz", "yyy"], words, {
      fps: 30,
      start: 10,
      end: 100,
    });
    expect(cues[0]).toBeLessThanOrEqual(100 - 8);
    expect(cues[1]).toBeLessThanOrEqual(100);
  });
});

describe("timeline layout", () => {
  it("places steps evenly and alternates when crowded", () => {
    const four = timelineLayout(4, 1600);
    expect(four.steps.map((s) => s.x)).toEqual([200, 600, 1000, 1400]);
    expect(four.alternate).toBe(false);
    const six = timelineLayout(6, 1600);
    expect(six.alternate).toBe(true);
    expect(six.steps.filter((s) => s.above)).toHaveLength(3);
    // Alternating labels may be wider than a slot but never collide with the same-side neighbour.
    expect(six.labelWidth).toBeLessThanOrEqual((1600 / 6) * 2);
  });

  it("mirrors in RTL", () => {
    const rtl = timelineLayout(2, 1000, { rtl: true });
    expect(rtl.steps.map((s) => s.x)).toEqual([750, 250]);
  });
});

describe("text fitting", () => {
  it("estimates widths per script", () => {
    expect(charWidthEm(" ")).toBeLessThan(charWidthEm("a"));
    expect(charWidthEm("W")).toBeGreaterThan(charWidthEm("i"));
    expect(charWidthEm("َ")).toBe(0); // fatha
    expect(measureTextEm("abc")).toBeCloseTo(
      measureTextEm("abc", { weightFactor: 1.1 }) / 1.1,
    );
  });

  it("wraps words into lines", () => {
    expect(countLines("", 40, 500)).toBe(0);
    expect(countLines("short", 40, 500)).toBe(1);
    expect(countLines("word ".repeat(40), 40, 500)).toBeGreaterThan(3);
    expect(countLines("a\nb", 40, 500)).toBe(2);
    expect(countLines("x".repeat(100), 40, 500)).toBeGreaterThan(1);
  });

  it("shrinks long text and keeps short text big", () => {
    const opts = { maxWidth: 1200, maxLines: 2, maxSize: 96, minSize: 30 };
    expect(fitFontSize("Hello", opts)).toBe(96);
    const long =
      "A considerably longer heading that will definitely not fit on two lines at the largest size available";
    const size = fitFontSize(long, opts);
    expect(size).toBeLessThan(96);
    expect(countLines(long, size, 1200)).toBeLessThanOrEqual(2);
    expect(fitFontSize("x ".repeat(500), opts)).toBe(30);
  });

  it("fits Arabic text too", () => {
    const ar =
      "مقدمة شاملة إلى تعلم الآلة وتطبيقاته العملية في تحليل البيانات الضخمة واتخاذ القرار";
    const size = fitFontSize(ar, {
      maxWidth: 1000,
      maxLines: 2,
      maxSize: 90,
      minSize: 30,
    });
    expect(countLines(ar, size, 1000)).toBeLessThanOrEqual(2);
  });

  it("respects max height", () => {
    const size = fitFontSize("one two three four five six seven eight", {
      maxWidth: 300,
      maxHeight: 100,
      maxSize: 80,
      minSize: 10,
      lineHeight: 1.2,
    });
    expect(
      countLines("one two three four five six seven eight", size, 300) *
        size *
        1.2,
    ).toBeLessThanOrEqual(100);
  });

  it("truncates at word boundaries", () => {
    expect(truncateText("short", 20)).toBe("short");
    expect(truncateText("the quick brown fox jumps over", 16)).toBe(
      "the quick brown…",
    );
    expect(truncateText("abcdefghijklmnop", 6).length).toBeLessThanOrEqual(6);
  });
});

describe("code tinting", () => {
  it("tokenizes keywords, strings, numbers, comments and calls", () => {
    const { tokens } = tokenizeLine(
      'const x = fetch("a", 42); // go',
      "javascript",
    );
    const kinds = Object.fromEntries(
      tokens.filter((t) => t.text.trim()).map((t) => [t.text, t.kind]),
    );
    expect(kinds.const).toBe("keyword");
    expect(kinds.fetch).toBe("function");
    expect(kinds['"a"']).toBe("string");
    expect(kinds["42"]).toBe("number");
    expect(kinds["// go"]).toBe("comment");
    expect(tokens.map((t) => t.text).join("")).toBe(
      'const x = fetch("a", 42); // go',
    );
  });

  it("supports hash comments in Python and SQL keywords", () => {
    const py = tokenizeLine("def f(x):  # double", "python").tokens;
    expect(py.find((t) => t.text === "def").kind).toBe("keyword");
    expect(py[py.length - 1]).toEqual({ text: "# double", kind: "comment" });
    const sql = tokenizeLine("SELECT name FROM users -- all", "sql").tokens;
    expect(sql.find((t) => t.text === "SELECT").kind).toBe("keyword");
    expect(sql[sql.length - 1].kind).toBe("comment");
  });

  it("tracks block comments across lines", () => {
    const lines = tokenizeCode("a /* start\nmiddle\nend */ b", "js");
    expect(lines[1]).toEqual([{ text: "middle", kind: "comment" }]);
    expect(lines[2][0]).toEqual({ text: "end */", kind: "comment" });
  });

  it("keeps plain text untouched and trims trailing blank lines", () => {
    expect(tokenizeCode("hello\n\n", "text")).toEqual([
      [{ text: "hello", kind: "plain" }],
    ]);
  });

  it("slices tokens for the typewriter", () => {
    const [line] = tokenizeCode("let ab = 1", "js");
    expect(
      sliceTokens(line, 5)
        .map((t) => t.text)
        .join(""),
    ).toBe("let a");
    expect(sliceTokens(line, 0)).toEqual([]);
    const { offsets, total } = lineOffsets(tokenizeCode("ab\ncde", "js"));
    expect(offsets).toEqual([0, 3]);
    expect(total).toBe(7);
  });

  it("sizes code to fit the window", () => {
    expect(codeFontSize(10, 40, { maxWidth: 1500, maxHeight: 500 })).toBe(33);
    expect(codeFontSize(60, 200, { maxWidth: 1500, maxHeight: 500 })).toBe(16);
  });
});

describe("colors + theme", () => {
  it("mixes and measures colors", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(alpha("#ff0000", 0.5)).toBe("rgba(255, 0, 0, 0.5)");
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(readableOn("#1f5c4a", ["#ffffff", "#000000"])).toBe("#ffffff");
    expect(readableOn("#f6f3ec", ["#ffffff", "#111111"])).toBe("#111111");
  });

  it("builds a legible theme even from a low-contrast brand", () => {
    const theme = buildTheme(
      {
        backgroundColor: "#ffffff",
        textColor: "#eeeeee",
        primaryColor: "#ffff00",
        accentColor: "#ffffaa",
      },
      { language: "en" },
    );
    expect(
      contrastRatio(theme.colors.text, theme.colors.bg),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(theme.colors.onPrimary, theme.colors.primary),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("picks script fonts and direction by language", () => {
    const ar = buildTheme({}, { language: "ar" });
    expect(ar.rtl).toBe(true);
    expect(ar.fonts.display.startsWith('"Cairo"')).toBe(true);
    expect(ar.tracking(0.1)).toBe("normal");
    const en = buildTheme(
      { fontFamily: 'Brand"; x' },
      { language: "en", direction: "ltr" },
    );
    expect(en.rtl).toBe(false);
    expect(en.fonts.display.startsWith('"Brand x", "Inter"')).toBe(true);
  });
});

describe("scene helpers", () => {
  it("degrades scenes that miss their data", () => {
    expect(
      effectiveSceneType({
        type: "diagram",
        diagram: { nodes: [{ id: "a", label: "A" }] },
      }),
    ).toBe("concept");
    expect(effectiveSceneType({ type: "diagram", bullets: ["x"] })).toBe(
      "bullets",
    );
    expect(effectiveSceneType({ type: "code" })).toBe("concept");
    expect(
      effectiveSceneType({ type: "stat", stat: { value: 5, label: "x" } }),
    ).toBe("stat");
    expect(
      effectiveSceneType({ type: "timeline", steps: [{ label: "a" }] }),
    ).toBe("timeline");
    expect(effectiveSceneType({ type: "summary" })).toBe("concept");
    expect(
      effectiveSceneType({
        type: "comparison",
        left: { title: "a", points: [] },
      }),
    ).toBe("comparison");
    expect(effectiveSceneType({ type: "weird" })).toBe("concept");
    for (const s of sampleVideoProps.en.scenes)
      expect(effectiveSceneType(s)).toBe(s.type);
  });

  it("prefers steps or bullets as list items", () => {
    const scene = { steps: [{ label: "S", detail: "d" }], bullets: ["B"] };
    expect(sceneItems(scene)).toEqual([{ label: "S", detail: "d" }]);
    expect(sceneItems(scene, { prefer: "bullets" })).toEqual([
      { label: "B", detail: "" },
    ]);
  });

  it("keeps numeric affixes in the LTR island and moves word affixes out", () => {
    expect(statParts({ prefix: "+", suffix: " مليار" }, "1.1")).toEqual({
      before: "",
      number: "+1.1",
      after: "مليار",
    });
    expect(statParts({ prefix: "$", suffix: "B+" }, "2.5")).toEqual({
      before: "",
      number: "$2.5B+",
      after: "",
    });
    expect(statParts({ prefix: "حوالي", suffix: "%" }, "40")).toEqual({
      before: "حوالي",
      number: "40%",
      after: "",
    });
  });

  it("formats numbers with Latin digits in both languages", () => {
    expect(formatNumber(1234.5, "en", 1)).toBe("1,234.5");
    expect(formatNumber(1234, "ar", 0)).toMatch(/^1.?234$/u);
    expect(decimalsOf(1.25)).toBe(2);
    expect(decimalsOf(3)).toBe(0);
    expect(decimalsOf(0.123456)).toBe(2);
  });
});

describe("motion presets", () => {
  it("slides from the start side (left in LTR, right in RTL)", () => {
    expect(enterStyle("slide-side", 0, { rtl: false }).transform).toContain(
      "-",
    );
    expect(enterStyle("slide-side", 0, { rtl: true }).transform).not.toContain(
      "(-",
    );
    expect(enterStyle("fade", 1).opacity).toBe(1);
    expect(enterStyle("draw", 0.5, { rtl: true }).clipPath).toContain(
      "inset(-20% 0 -20% 50%)",
    );
  });

  it("typewriter slices by char or word", () => {
    expect(typewriterSlice("hello", 0.4)).toBe("he");
    expect(typewriterSlice("مرحبا بكم في الدرس", 0.5, { byWord: true })).toBe(
      "مرحبا بكم",
    );
    expect(typewriterSlice("abc", 2)).toBe("abc");
  });

  it("zooms slowly over the scene", () => {
    expect(zoomScale(0, 100)).toBe(1);
    expect(zoomScale(100, 100, 0.06)).toBeCloseTo(1.06);
  });
});

describe("props normalization", () => {
  it("passes valid props through the schema", () => {
    const out = normalizeVideoProps(sampleVideoProps.ar);
    expect(out.scenes).toHaveLength(sampleVideoProps.ar.scenes.length);
    expect(out.direction).toBe("rtl");
  });

  it("repairs broken props instead of throwing", () => {
    const out = normalizeVideoProps({
      title: "T",
      language: "ar",
      brand: { primaryColor: "red" },
      fps: 30,
      scenes: [
        {
          type: "diagram",
          narration: "",
          durationInFrames: "x",
          motion: { enter: "spin" },
          diagram: { nodes: "nope" },
        },
      ],
    });
    expect(out.direction).toBe("rtl");
    expect(out.brand.primaryColor).toBe("#1f5c4a");
    expect(out.scenes[0].durationInFrames).toBe(240);
    expect(out.scenes[0].motion.enter).toBe("fade");
    expect(effectiveSceneType(out.scenes[0])).toBe("concept");
  });

  it("never throws on garbage", () => {
    expect(() => normalizeVideoProps(undefined)).not.toThrow();
    expect(normalizeVideoProps(null).scenes).toEqual([]);
  });
});

describe("icons + labels", () => {
  it("resolves exact names, aliases and keywords", () => {
    expect(resolveIconName("Database")).toBe("Database");
    expect(resolveIconName("database")).toBe("Database");
    expect(resolveIconName("LightbulbIcon")).toBe("Lightbulb");
    expect(resolveIconName("Home")).toBe("House");
    expect(resolveIconName("cloud-upload")).toBe("Cloud");
    expect(resolveIconName("TotallyUnknown")).toBe("Sparkles");
    expect(resolveIconName("", "Lightbulb")).toBe("Lightbulb");
    expect(SUPPORTED_ICON_NAMES.length).toBeGreaterThan(100);
  });

  it("has every video label in both languages", () => {
    const en = videoLabels("en");
    const ar = videoLabels("ar");
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
    expect(ar.keyTakeaways).not.toBe(en.keyTakeaways);
    expect(videoLabels("fr").keyTakeaways).toBe(en.keyTakeaways);
  });
});

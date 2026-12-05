import { describe, expect, it } from "vitest";

import {
  AA_NORMAL,
  applyAlpha,
  hexToHsv,
  hexToOklch,
  hsvToHex,
  oklchToHex,
  contrastRatio,
  flattenPaints,
  pairRatio,
  paintOver,
  parsePaint,
  meetsContrast,
  mixHex,
  normalizeHex,
  parseHex,
  pickAccessibleColor,
  relativeLuminance,
  roundRatio,
} from "./index";

const rgb = (hex: string) => {
  const parsed = parseHex(hex);
  if (!parsed) throw new Error(`test fixture is not a hex color: ${hex}`);
  return parsed;
};

describe("normalizeHex", () => {
  it("expands 3-digit hex and uppercases", () => {
    expect(normalizeHex("#abc")).toBe("#AABBCC");
    expect(normalizeHex("#7a5a2f")).toBe("#7A5A2F");
    expect(normalizeHex("  #FFF  ")).toBe("#FFFFFF");
  });

  it("returns empty string for anything that is not a 3- or 6-digit hex", () => {
    // 4- and 5-digit inputs are the case #236 called out: a `{3,6}` quantifier
    // accepts them, and they are always a typo rather than a color.
    for (const input of ["#1234", "#12345", "#GGGGGG", "red", "", "1F1A15"]) {
      expect(normalizeHex(input)).toBe("");
    }
  });
});

describe("contrastRatio", () => {
  // Golden values, computed independently of this implementation. If the math
  // drifts these move, which is the point — they are not snapshots of intent.
  it.each([
    ["#000000", "#FFFFFF", 21],
    ["#7A5A2F", "#FFFFFF", 6.3],
    ["#D6B988", "#1F1A15", 9.17],
    ["#C9A56F", "#F7F3EC", 2.09],
  ])("%s on %s is %s:1", (foreground, background, expected) => {
    expect(roundRatio(contrastRatio(rgb(foreground), rgb(background)))).toBe(
      expected,
    );
  });

  it("is symmetric", () => {
    expect(contrastRatio(rgb("#123456"), rgb("#FEDCBA"))).toBeCloseTo(
      contrastRatio(rgb("#FEDCBA"), rgb("#123456")),
      12,
    );
  });

  it("returns the exact ratio, unrounded", () => {
    expect(contrastRatio(rgb("#006FFB"), rgb("#FFFFFF"))).toBeCloseTo(
      4.499888,
      5,
    );
  });
});

describe("meetsContrast", () => {
  /**
   * The regression lock for the rounding contract.
   *
   * `#006FFB` scores 4.499888 against white — below AA, but it rounds to 4.50.
   * It pins the contract, not a live colour: rounding is an explicit per-caller
   * option, so extracting the math here must not quietly tighten a caller that
   * relies on it. The live one is the web Settings accent resolver
   * (`apps/web/components/settings/resolve-chapter-accent.ts`), which rounds
   * against the dark card; its own `ratioOn` comment counts the 9,686 colours in
   * that surface's `[4.495, 4.5)` band.
   *
   * If either expectation below flips, that resolver's verdict on those colours
   * flips with it.
   */
  it("honors the rounding policy at the AA boundary", () => {
    const accent = rgb("#006FFB");
    const white = rgb("#FFFFFF");

    expect(meetsContrast(accent, white, { round: true })).toBe(true);
    expect(meetsContrast(accent, white, { round: false })).toBe(false);
  });

  it("compares exactly by default", () => {
    expect(meetsContrast(rgb("#006FFB"), rgb("#FFFFFF"))).toBe(false);
  });

  it("respects a custom minimum", () => {
    // 2.63:1 clears nothing at AA but is above a 2.0 floor.
    const pair = [rgb("#7A5A2F"), rgb("#221E18")] as const;
    expect(meetsContrast(...pair, { minimum: AA_NORMAL })).toBe(false);
    expect(meetsContrast(...pair, { minimum: 2 })).toBe(true);
  });
});

describe("pickAccessibleColor", () => {
  // A fixture ladder (legacy bronze / lighter bronze / bone), not a live one.
  const LADDER = ["#7A5A2F", "#C8A062", "#F7F3EC"] as const;

  it("returns the first candidate that clears the threshold", () => {
    // Bronze is legible on bone, so the ladder stops immediately.
    expect(pickAccessibleColor(LADDER, rgb("#F7F3EC"))).toBe("#7A5A2F");
  });

  /**
   * This is #797's defect, stated as a test.
   *
   * Bronze scores 2.63:1 on the dark card — worse than inputs it would be
   * substituted for. A resolver that emits its fallback unchecked would return
   * bronze here; escalating through the ladder returns a legible color instead.
   */
  it("escalates past a fallback that is itself illegible", () => {
    const onDarkCard = pickAccessibleColor(LADDER, rgb("#221E18"));

    expect(onDarkCard).not.toBe("#7A5A2F");
    expect(meetsContrast(rgb(onDarkCard), rgb("#221E18"))).toBe(true);
  });

  it("returns null when no candidate passes", () => {
    expect(pickAccessibleColor(["#FFFFFF", "#FEFEFE"], rgb("#FFFFFF"))).toBe(
      null,
    );
  });

  /**
   * A ladder anchored at ink and bone is not automatically safe. Mid-tone
   * backgrounds fail against both ends, which is why this returns null instead
   * of quietly emitting its last entry — the caller has to name a last resort.
   */
  it("runs dry on a mid-tone background", () => {
    expect(pickAccessibleColor(["#1F1A15", "#FAF7F2"], rgb("#767676"))).toBe(
      null,
    );
  });

  it("skips unparseable candidates rather than emitting them", () => {
    expect(
      pickAccessibleColor(["not-a-color", "#000000"], rgb("#FFFFFF")),
    ).toBe("#000000");
  });
});

describe("mixHex / applyAlpha", () => {
  it("mixes at the endpoints and the midpoint", () => {
    expect(mixHex("#000000", "#FFFFFF", 0)).toBe("#000000");
    expect(mixHex("#000000", "#FFFFFF", 1)).toBe("#FFFFFF");
    expect(mixHex("#000000", "#FFFFFF", 0.5)).toBe("#808080");
  });

  it("flattens alpha over an opaque background", () => {
    expect(applyAlpha("#FFFFFF", 0, "#123456")).toBe("#123456");
    expect(applyAlpha("#FFFFFF", 1, "#123456")).toBe("#FFFFFF");
  });

  // Deliberately not asserted: the exact rounding of intermediate channel
  // values. Callers persist these as brand tokens, so the values are pinned by
  // the chapter-theme palette tests against real chapter colors rather than
  // here, where a hand-picked pair would only restate the arithmetic.
});

describe("relativeLuminance", () => {
  it("anchors at the ends of the range", () => {
    expect(relativeLuminance(rgb("#000000"))).toBe(0);
    expect(relativeLuminance(rgb("#FFFFFF"))).toBeCloseTo(1, 12);
  });
});

describe("OKLCH", () => {
  it("reads known colors at their published coordinates", () => {
    const white = hexToOklch("#FFFFFF");
    expect(white?.l).toBeCloseTo(1, 3);
    expect(white?.c).toBeCloseTo(0, 3);
    const red = hexToOklch("#FF0000");
    expect(red?.l).toBeCloseTo(0.628, 3);
    expect(red?.c).toBeCloseTo(0.2577, 3);
    expect(red?.h).toBeCloseTo(29.23, 1);
    expect(hexToOklch("nope")).toBeNull();
  });

  it("round-trips every sRGB color it is given", () => {
    for (const hex of [
      "#F2994A",
      "#B392F0",
      "#0B0A0D",
      "#34323A",
      "#5CC8F0",
      "#000000",
      "#FFFFFF",
    ]) {
      const oklch = hexToOklch(hex);
      expect(oklch).not.toBeNull();
      expect(oklchToHex(oklch!)).toBe(hex);
    }
  });

  it("keeps lightness and hue and drops chroma for a color sRGB can't show", () => {
    const hex = oklchToHex({ l: 0.8, c: 0.37, h: 265 });
    const back = hexToOklch(hex)!;
    expect(back.l).toBeCloseTo(0.8, 2);
    expect(back.h).toBeCloseTo(265, 0);
    expect(back.c).toBeLessThan(0.37);
  });

  it("never returns a non-color for non-finite input", () => {
    expect(oklchToHex({ l: Number.NaN, c: Number.NaN, h: Number.NaN })).toBe(
      "#000000",
    );
  });
});

describe("HSV", () => {
  it("reads and writes the primaries and greys", () => {
    expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe("#FF0000");
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe("#00FF00");
    expect(hsvToHex({ h: 240, s: 1, v: 1 })).toBe("#0000FF");
    expect(hsvToHex({ h: 300, s: 0, v: 0.5 })).toBe("#808080");
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
    expect(hexToHsv("nope")).toBeNull();
  });

  it("round-trips sRGB colors", () => {
    for (const hex of ["#F2994A", "#B392F0", "#3DD6C4", "#0B0A0D", "#FFFFFF"]) {
      expect(hsvToHex(hexToHsv(hex)!)).toBe(hex);
    }
  });

  it("clamps out-of-range parts instead of making a non-color", () => {
    expect(hsvToHex({ h: 360, s: 2, v: -1 })).toBe("#000000");
    expect(hsvToHex({ h: -120, s: 1, v: 1 })).toBe("#0000FF");
    expect(hsvToHex({ h: Number.NaN, s: 1, v: 1 })).toBe("#FF0000");
  });
});

describe("layers (#6679)", () => {
  it("reads the paints the tokens write", () => {
    expect(parsePaint("#0b0a0d")).toEqual({
      rgb: { r: 11, g: 10, b: 13 },
      alpha: 1,
    });
    expect(parsePaint("rgba(255, 255, 255, 0.52)")).toEqual({
      rgb: { r: 255, g: 255, b: 255 },
      alpha: 0.52,
    });
    expect(parsePaint({ paint: "#ffffff", alpha: 0.3 }).alpha).toBe(0.3);
    // An rgba paint drawn at an extra alpha keeps its own: 0.5 × 0.4.
    expect(
      parsePaint({ paint: "rgba(255, 255, 255, 0.5)", alpha: 0.4 }).alpha,
    ).toBeCloseTo(0.2);
    expect(() => parsePaint("white")).toThrow();
  });

  it("composites a stack bottom first", () => {
    expect(flattenPaints(["#000000", "rgba(255, 255, 255, 0.5)"])).toEqual({
      r: 127.5,
      g: 127.5,
      b: 127.5,
    });
    expect(
      paintOver({ paint: "#ffffff", alpha: 0 }, { r: 1, g: 2, b: 3 }),
    ).toEqual({
      r: 1,
      g: 2,
      b: 3,
    });
  });

  it("measures a pair as its flattened text on its flattened surface", () => {
    const pair = {
      what: "",
      textToken: "t",
      on: "",
      text: "#ffffff",
      stack: ["#000000"],
    };
    expect(pairRatio(pair)).toBeCloseTo(21, 5);
  });

  it("composites the text's own alpha onto the surface", () => {
    const half = {
      what: "",
      textToken: "t",
      on: "",
      text: "rgba(255, 255, 255, 0.5)",
      stack: ["#000000"],
    };
    expect(pairRatio(half)).toBeCloseTo(
      contrastRatio({ r: 127.5, g: 127.5, b: 127.5 }, { r: 0, g: 0, b: 0 }),
      5,
    );
    expect(pairRatio(half)).toBeLessThan(6);
  });
});

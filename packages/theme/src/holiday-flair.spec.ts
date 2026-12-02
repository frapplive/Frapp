import { describe, expect, it } from "vitest";
import { menorahGlyph } from "./holiday-flair";

const FLAME_GOLD = "#F5C54A";
const flames = (candles: number) =>
  menorahGlyph(candles).paths.filter((p) => p.fill === FLAME_GOLD).length;

/** Hanukkah's menorah (#6521): the shamash always lit, plus one candle a night. */
describe("menorahGlyph", () => {
  it("lights the shamash and that night's candles, up to all eight", () => {
    for (let night = 1; night <= 8; night++) {
      expect(flames(night)).toBe(night + 1);
    }
  });

  it("always stands all eight candles and the shamash", () => {
    // Foot, stem, bar, the shamash, and eight candles.
    const unlit = menorahGlyph(1).paths.filter((p) => p.fill !== FLAME_GOLD);
    expect(unlit).toHaveLength(3 + 1 + 8);
  });

  it("lights the rightmost candles first, as they're set right to left", () => {
    const firstFlame = menorahGlyph(1).paths.filter(
      (p) => p.fill === FLAME_GOLD,
    )[1]!;
    expect(firstFlame.d.startsWith("M28 ")).toBe(true);
  });

  it("holds a count outside 1 to 8 inside it", () => {
    expect(flames(12)).toBe(9);
    expect(flames(0)).toBe(1);
  });
});

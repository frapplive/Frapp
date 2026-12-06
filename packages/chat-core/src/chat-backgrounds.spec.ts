import { describe, expect, it } from "vitest";
import {
  chatBackgroundPaintSamples,
  chatBackgroundPaints,
  chatBackgroundPhotoWorstPixelOn,
} from "./chat-backgrounds";

/**
 * The legacy look's ground (`signetDarkTokens.color.surface.background`),
 * written out because this package cannot read `@repo/theme`, which reads
 * it.
 */
const LEGACY_GROUND = "#0B0A0D";

/**
 * The paints moved here from `@repo/theme` in #6851 so both looks could draw
 * them. These are the pixel colours the legacy look's AA guard measured the
 * day before the move, so the move, and any later edit, cannot change what
 * a chapter's picked background looks like without this failing first.
 */
const SAMPLES_BEFORE_THE_MOVE = {
  plain: ["#0B0A0D"],
  "gold-glow": ["#0B0A08", "#2D2612", "#1C180D", "#3B3216"],
  midnight: ["#07080C", "#0F1730", "#0B0F1D", "#07080C"],
  "game-day": [
    "#0E1A10",
    "#0E1A10",
    "#0C170E",
    "#1F2A21",
    "#1F2A21",
    "#1D271F",
  ],
  letters: ["#0C0C0C", "#16150F"],
  holiday: [
    "#07130D",
    "#0E2219",
    "#0A1912",
    "#07130D",
    "#201614",
    "#26231E",
    "#221B18",
    "#201614",
    "#161511",
    "#1D221C",
    "#191A16",
    "#161511",
    "#2D1717",
    "#332321",
    "#2F1C1B",
    "#2D1717",
    "#202B25",
    "#263830",
    "#23302A",
    "#202B25",
    "#362D2C",
    "#3C3935",
    "#38322F",
    "#362D2C",
    "#2D2C29",
    "#343833",
    "#30312D",
    "#2D2C29",
    "#422E2E",
    "#473937",
    "#443332",
    "#422E2E",
  ],
  hanukkah: [
    "#060B1A",
    "#0C1734",
    "#091127",
    "#060B1A",
    "#101524",
    "#15203D",
    "#131B30",
    "#101524",
    "#0C1120",
    "#121D39",
    "#0F172D",
    "#0C1120",
    "#161B2A",
    "#1A2542",
    "#182135",
    "#161B2A",
    "#1F2331",
    "#242E48",
    "#22293D",
    "#1F2331",
    "#282C3A",
    "#2C3650",
    "#2B3245",
    "#282C3A",
    "#242936",
    "#2A344D",
    "#272E42",
    "#242936",
    "#2D323F",
    "#313B55",
    "#2F3749",
    "#2D323F",
  ],
} as const;

describe("chat backgrounds", () => {
  const paints = chatBackgroundPaints(LEGACY_GROUND);

  it("draws every built-in as it was drawn before the paints moved here", () => {
    expect(Object.keys(paints)).toEqual(Object.keys(SAMPLES_BEFORE_THE_MOVE));
    for (const [key, samples] of Object.entries(SAMPLES_BEFORE_THE_MOVE)) {
      expect(
        chatBackgroundPaintSamples(paints[key as keyof typeof paints]),
        key,
      ).toEqual(samples);
    }
    expect(chatBackgroundPhotoWorstPixelOn(LEGACY_GROUND)).toBe("#28272A");
  });

  it("takes only Plain from the look: its window's colour", () => {
    const other = chatBackgroundPaints("#101010");
    expect(other.plain).toEqual({ base: "#101010", layers: [] });
    for (const key of Object.keys(paints) as (keyof typeof paints)[]) {
      if (key !== "plain") expect(other[key]).toBe(paints[key]);
    }
  });

  it("tints a photo's worst pixel with the look's ground", () => {
    expect(chatBackgroundPhotoWorstPixelOn("#000000")).toBe("#1F1F1F");
  });

  it("writes the letters twice on their tile, inside it", () => {
    const layer = paints.letters.layers[0];
    if (layer?.kind !== "letters") throw new Error("Letters has no letters");
    for (const mark of layer.marks) {
      expect(mark.x).toBeLessThan(layer.width);
      expect(mark.y).toBeLessThanOrEqual(layer.height);
    }
  });
});

import { AA_LARGE, AA_NORMAL, pairRatio, type Paint } from "@repo/color";
import { UNCOLORED, paper, plateOf } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import { PLATE_INK } from "@/frapp/ui/on-plate";

/** What a chapter or a role can be: the ends of the scale, and between. */
const COLOURS = [
  "#000000",
  "#ffffff",
  "#0a1f44",
  "#808080",
  "#ff0000",
  "#0000ff",
  "#ffff00",
  "#00a651",
  "#8b1e2d",
  "#5b2c83",
  "#efb63b",
  "#cfc5b6",
];

const reads = (ink: string, surface: readonly Paint[]) =>
  pairRatio({ what: "", textToken: "", text: ink, on: "", stack: surface });

describe.each(COLOURS)("a control on a plate that is %s", (colour) => {
  const { stub, near, far, ink } = plateOf(colour);
  const end = ink === "dark" ? "day" : "night";

  it("can be read in the dark, on its own pill and off it", () => {
    const { words, quiet, under, good } = PLATE_INK.rest;
    for (const side of [near, far])
      for (const surface of [[side], [side, under]]) {
        expect(reads(words, surface)).toBeGreaterThanOrEqual(AA_NORMAL);
        // An arrow or a lock, never words.
        expect(reads(quiet, surface)).toBeGreaterThanOrEqual(AA_LARGE);
        expect(reads(good, surface)).toBeGreaterThanOrEqual(AA_LARGE);
      }
  });

  it("can be read on its bright end", () => {
    const { words, quiet, under, good } = PLATE_INK[end];
    for (const surface of [[stub], [stub, under]]) {
      expect(reads(words, surface)).toBeGreaterThanOrEqual(AA_NORMAL);
      // An arrow or a lock, never words.
      expect(reads(quiet, surface)).toBeGreaterThanOrEqual(AA_LARGE);
      expect(reads(good, surface)).toBeGreaterThanOrEqual(AA_LARGE);
    }
  });
});

it("can be read while it is still to be written, on a plate with no color", () => {
  expect(
    reads(paper.inkMuted, [plateOf(UNCOLORED).stub]),
  ).toBeGreaterThanOrEqual(AA_NORMAL);
});

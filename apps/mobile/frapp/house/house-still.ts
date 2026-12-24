import type { HouseWhere } from "@repo/hooks/house-behind";

/* eslint-disable @typescript-eslint/no-require-imports -- a bundled image is a `require` in React Native. */
const STILLS: Record<HouseWhere, () => number> = {
  street: () => require("../../assets/images/house-street.webp") as number,
  chapter: () => require("../../assets/images/house-room.webp") as number,
  council: () => require("../../assets/images/house-council.webp") as number,
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** The phone the pictures are drawn on, and what the words take of it at the foot (`scripts/house-stills.cjs`). */
export const STILL = { wide: 402, high: 874, words: 320 } as const;

/**
 * How far up a still goes in a window this big, filling it, so that the dark
 * its words are read on starts where this screen's words do.
 */
export function stillRise(
  window: { width: number; height: number },
  words: number,
): number {
  const scale = Math.max(window.width / STILL.wide, window.height / STILL.high);
  const under = (window.height - STILL.high * scale) / 2;
  return Math.max(0, Math.round(words - under - STILL.words * scale));
}

/**
 * The house as a picture, drawn by `scripts/house-stills.cjs`: from the
 * street, or the room inside, a chapter's or a council's.
 */
export const houseStill = (where: HouseWhere): number => STILLS[where]();

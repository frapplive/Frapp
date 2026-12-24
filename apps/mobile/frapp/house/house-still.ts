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
 * street, or the room inside.
 */
export function houseStill(inside: boolean): number {
  /* eslint-disable @typescript-eslint/no-require-imports -- a bundled image is a `require` in React Native. */
  return inside
    ? (require("../../assets/images/house-room.webp") as number)
    : (require("../../assets/images/house-street.webp") as number);
  /* eslint-enable @typescript-eslint/no-require-imports */
}

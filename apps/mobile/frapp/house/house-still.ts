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

import type { HouseWhere } from "@repo/hooks/house-behind";

/* eslint-disable @typescript-eslint/no-require-imports -- a bundled image is a `require` in React Native. */
const STILLS: Record<HouseWhere, () => number> = {
  street: () => require("../../assets/images/house-street.webp") as number,
  chapter: () => require("../../assets/images/house-room.webp") as number,
  council: () => require("../../assets/images/house-council.webp") as number,
};
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * The house as a picture, drawn by `scripts/house-stills.cjs`: from the
 * street, or the room inside, a chapter's or a council's.
 */
export const houseStill = (where: HouseWhere): number => STILLS[where]();

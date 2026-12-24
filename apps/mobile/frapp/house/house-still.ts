import type { HouseWhere } from "@repo/hooks/house-behind";
import type { HouseFrame } from "@repo/house-scene/view";
import { phoneUnit, streetStands } from "@repo/house-scene/stands";
import drawn from "./house-stills.json";

/* eslint-disable @typescript-eslint/no-require-imports -- a bundled image is a `require` in React Native. */
const STILLS: Record<HouseWhere, () => number> = {
  street: () => require("../../assets/images/house-street.webp") as number,
  chapter: () => require("../../assets/images/house-room.webp") as number,
  council: () => require("../../assets/images/house-council.webp") as number,
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** The phone the pictures are drawn on, and what is left free of it for the house (`scripts/house-stills.cjs`). */
const STILL = drawn.still;

type Window = { width: number; height: number };
type Free = Pick<HouseFrame, "top" | "bottom">;

const houseIn = ({ width, height }: Window, { top, bottom }: Free) =>
  streetStands(phoneUnit(width), height, { top, bottom, left: 0 });

/**
 * How big a still is drawn in this window, which it fills, and where it
 * starts. From the street the house is at the place
 * where the drawing will put it, so nothing moves as that takes over. Its sky
 * goes on over the top of a phone, for the screens whose words leave the house
 * more room. The room's dark starts where this screen's words do.
 */
export function stillPlace(
  window: Window,
  free: Free,
  inside: boolean,
): { width: number; height: number; top: number; left: number } {
  const { high, ...drawnFor } = inside ? STILL.room : STILL.street;
  const scale = Math.max(window.width / STILL.wide, window.height / high);
  const [width, height] = [STILL.wide * scale, high * scale];
  const at = inside
    ? Math.min(
        (window.height - height) / 2,
        window.height - free.bottom - (high - drawnFor.bottom) * scale,
      )
    : houseIn(window, free).top -
      houseIn({ width: STILL.wide, height: high }, drawnFor).top * scale;
  // Never with a gap over it: that is where the sky is.
  const top = Math.min(0, Math.round(at));
  const left = (window.width - width) / 2;
  return { width, height, top, left };
}

/**
 * The house as a picture, drawn by `scripts/house-stills.cjs`: from the
 * street, or the room inside, a chapter's or a council's.
 */
export const houseStill = (where: HouseWhere): number => STILLS[where]();

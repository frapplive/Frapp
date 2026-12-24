import type { HouseFrame } from "@repo/house-scene/view";
import { phoneUnit, streetStands } from "@repo/house-scene/stands";
import drawn from "./house-stills.json";

/** The phone the pictures are drawn on, and what is left free of it for the house (`scripts/house-stills.cjs`). */
const STILL = drawn.still;

type Window = { width: number; height: number };
type Free = Pick<HouseFrame, "top" | "bottom">;

/** The house from the street, a chapter's room or a council's in it, or the light that fills the screen once you are through its door. */
export type HouseStill = "street" | "room" | "council" | "light";

/** Which picture that is here: a short phone has a street of its own, or the tall one's moon is cut off by its top. */
const pictureFor = <Still extends HouseStill>(
  { width, height }: Window,
  still: Still,
) => (still === "street" && height < width * 2 ? "short" : still);

const houseIn = ({ width, height }: Window, { top, bottom }: Free) =>
  streetStands(phoneUnit(width), height, { top, bottom, left: 0 });

/**
 * How big a still is drawn in this window, which it fills, and where it
 * starts. From the street the house is at the place
 * where the drawing will put it, so nothing moves as that takes over. Its sky
 * goes on over the top of a phone, for the screens whose words leave the house
 * more room. The room's dark starts where this screen's words do. The light has
 * no words on it, so it stands in the middle.
 */
export function stillPlace(
  window: Window,
  free: Free,
  still: HouseStill,
): { width: number; height: number; top: number; left: number } {
  // Both rooms are drawn with the same left free.
  const as = still === "council" ? "room" : still;
  const { high, ...drawnFor } = STILL[pictureFor(window, as)];
  const scale = Math.max(window.width / STILL.wide, window.height / high);
  const [width, height] = [STILL.wide * scale, high * scale];
  const middle = (window.height - height) / 2;
  const at = {
    street: () =>
      houseIn(window, free).top -
      houseIn({ width: STILL.wide, height: high }, drawnFor).top * scale,
    room: () =>
      Math.min(
        middle,
        window.height - free.bottom - (high - drawnFor.bottom) * scale,
      ),
    light: () => middle,
  }[as]();
  // Never with a gap over it: that is where the sky is.
  const top = Math.min(0, Math.round(at));
  const left = (window.width - width) / 2;
  return { width, height, top, left };
}

/**
 * The house as a picture, drawn by `scripts/house-stills.cjs`.
 */
export function houseStill(window: Window, still: HouseStill): number {
  /* eslint-disable @typescript-eslint/no-require-imports -- a bundled image is a `require` in React Native. */
  switch (pictureFor(window, still)) {
    case "room":
      return require("../../assets/images/house-room.webp") as number;
    case "council":
      return require("../../assets/images/house-council.webp") as number;
    case "short":
      return require("../../assets/images/house-short.webp") as number;
    case "street":
      return require("../../assets/images/house-street.webp") as number;
    case "light":
      return require("../../assets/images/house-light.webp") as number;
  }
  /* eslint-enable @typescript-eslint/no-require-imports */
}

import { paper } from "@repo/theme/paper";
import { size } from "@repo/theme/phone";
import { PLATE_INK_NAMES } from "./plate-ink";
import type { PlateSide } from "./stands-on";

export {
  OnBarProvider,
  OnHouseProvider,
  OnPlateProvider,
  useOnBar,
  useOnHouse,
  useOnPlate,
} from "./stands-on";

/** The bar's own margin round a control in its first row. */
export const BAR_EDGE = (size.barRow - size.barControl) / 2;

/** How far the bar's words grow with the phone's text size: it is one height. */
export const BAR_WORD_MAX_SCALE = 1.3;

/** How small a button's words, or a pill's, get before they are cut instead. */
export const BAR_WORD_LEAST = 0.8;

const inkOf = (side: PlateSide) => {
  const { words, quiet, under, good } = PLATE_INK_NAMES[side];
  return {
    words: paper[words],
    quiet: paper[quiet],
    under: paper[under],
    good: paper[good],
  };
};

/** What each side of a plate is written and pressed in. */
export const PLATE_INK: Record<PlateSide, ReturnType<typeof inkOf>> = {
  rest: inkOf("rest"),
  night: inkOf("night"),
  day: inkOf("day"),
};

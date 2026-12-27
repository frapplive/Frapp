import { paper } from "@repo/theme/paper";
import { PLATE_INK_NAMES } from "./plate-ink";
import type { PlateSide } from "./stands-on";

export {
  OnHouseProvider,
  OnPlateProvider,
  useOnHouse,
  useOnPlate,
} from "./stands-on";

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

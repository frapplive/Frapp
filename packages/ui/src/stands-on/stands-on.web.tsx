import { FOCUS_CLASS, FOCUS_ON_END_CLASS } from "../focus/focus.web";
import type { PlateSide } from "./stands-on";

export {
  OnHouseProvider,
  OnPlateProvider,
  useOnHouse,
  useOnPlate,
} from "./stands-on";

/** The keyboard's ring on each side of a plate, clear of the control. */
export const PLATE_FOCUS_CLASSES = {
  rest: FOCUS_CLASS,
  night: FOCUS_CLASS,
  day: FOCUS_ON_END_CLASS,
} as const satisfies Record<PlateSide, string>;

/** What each side of a plate is written in. */
export const PLATE_INK_CLASSES = {
  rest: "fr:text-paper-ink-light",
  night: "fr:text-paper-ink-light",
  day: "fr:text-paper-ink",
} as const satisfies Record<PlateSide, string>;

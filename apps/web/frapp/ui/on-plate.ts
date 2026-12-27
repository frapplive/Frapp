"use client";

import { createContext, useContext } from "react";
import { FOCUS_CLASS, FOCUS_ON_END_CLASS } from "./focus";

/**
 * What a control stands on when it is on a plate (`./plate`): its dark `rest`,
 * or its bright end in `day`, or in `night` where the color itself is dark.
 * `null` is the page. A pick, a switch and a lock read it, so a page puts
 * them on a plate as they are. What floats over it (a list, a dialog) is off
 * it again.
 */
type OnPlate = "rest" | "day" | "night" | null;

const OnPlateContext = createContext<OnPlate>(null);
export const OnPlateProvider = OnPlateContext.Provider;
export const useOnPlate = () => useContext(OnPlateContext);

/** The keyboard's ring on each side of a plate, clear of the control. */
export const PLATE_FOCUS_CLASSES = {
  rest: FOCUS_CLASS,
  night: FOCUS_CLASS,
  day: FOCUS_ON_END_CLASS,
} as const satisfies Record<NonNullable<OnPlate>, string>;

/** What each side of a plate is written in. */
export const PLATE_INK_CLASSES = {
  rest: "fr:text-paper-ink-light",
  night: "fr:text-paper-ink-light",
  day: "fr:text-paper-ink",
} as const satisfies Record<NonNullable<OnPlate>, string>;

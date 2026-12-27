import { createContext, useContext } from "react";

/**
 * Whether the drawn house is behind this: the pages before the app. A field
 * and a quiet button stand on floors of their own there (`color.onHouseField`,
 * `color.onHouseButton`), since the picture moves behind them. What floats
 * over such a page (a dialog) is off the house again.
 */
const OnHouse = createContext(false);
export const OnHouseProvider = OnHouse.Provider;
export const useOnHouse = () => useContext(OnHouse);

/**
 * What a control stands on when it is on a plate (`Plate`): its dark `rest`,
 * or its bright end in `day`, or in `night` where the color itself is dark.
 * `null` is the page. A pick, a switch and a lock read it, so a page puts
 * them on a plate as they are. What floats over it (a list, a dialog) is off
 * it again.
 */
export type PlateSide = "rest" | "day" | "night";
const OnPlate = createContext<PlateSide | null>(null);
export const OnPlateProvider = OnPlate.Provider;
export const useOnPlate = () => useContext(OnPlate);

/**
 * How a button stands in the phone's bar's own row: as wide as its words, or,
 * among a question's answers, sharing the row out. `null` is not in it.
 */
const OnBar = createContext<"own" | "share" | null>(null);
export const OnBarProvider = OnBar.Provider;
export const useOnBar = () => useContext(OnBar);

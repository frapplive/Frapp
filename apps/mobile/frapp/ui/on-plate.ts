import { createContext, useContext } from "react";
import { paper } from "@repo/theme/paper";

/**
 * What a control stands on when it is on a plate (`./plate`): its dark `rest`,
 * or its bright end in `day`, or in `night` where the color itself is dark.
 * `null` is the page. A pick, a switch and a lock read it, so a screen puts
 * them on a plate as they are.
 */
type OnPlate = "rest" | "day" | "night" | null;

const OnPlateContext = createContext<OnPlate>(null);
export const OnPlateProvider = OnPlateContext.Provider;
export const useOnPlate = () => useContext(OnPlateContext);

/** What each side of a plate is written and pressed in. */
export const PLATE_INK = {
  rest: {
    words: paper.inkLight,
    quiet: paper.inkLightMuted,
    under: paper.labelNight,
    good: paper.inkGreenLight,
  },
  night: {
    words: paper.inkLight,
    quiet: paper.inkLight,
    under: paper.labelNight,
    good: paper.inkLight,
  },
  day: {
    words: paper.ink,
    quiet: paper.ink,
    under: paper.label,
    good: paper.ink,
  },
} as const satisfies Record<NonNullable<OnPlate>, object>;

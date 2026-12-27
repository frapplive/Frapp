import type { paper } from "@repo/theme/paper";
import type { PlateSide } from "./stands-on";

/**
 * What each side of a plate is written and pressed in, as names on the paper
 * scale. Every look that stands on a plate reads it (`plateInk`), so a switch,
 * a lock and a pick on one plate are in one ink.
 */
export const PLATE_INK_NAMES = {
  rest: {
    words: "inkLight",
    /** An arrow or a lock, never words. */
    quiet: "inkLightMuted",
    under: "labelNight",
    good: "inkGreenLight",
  },
  night: {
    words: "inkLight",
    quiet: "inkLight",
    under: "labelNight",
    good: "inkLight",
  },
  day: { words: "ink", quiet: "ink", under: "label", good: "ink" },
} as const satisfies Record<PlateSide, Record<string, keyof typeof paper>>;

type Names = typeof PLATE_INK_NAMES;

/** That ink as a look names a color. */
export const plateInk = <
  Side extends PlateSide,
  Of extends keyof Names[Side] & string,
>(
  side: Side,
  of: Of,
) => `paper.${PLATE_INK_NAMES[side][of] as Names[Side][Of] & string}` as const;

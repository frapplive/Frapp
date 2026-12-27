import { LOCKED_WORDS } from "@repo/validation";
import type { Lock } from "../locked/locked-here";
import type { PlateSide } from "../stands-on/stands-on";

/**
 * One setting that is on or off, and takes effect the moment it is pressed,
 * with no Save. It has no words of its own: the row it sits in names it, and
 * `label` says the same to a screen reader.
 */
export type SwitchProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** What it turns on, for a screen reader: the words of its row. */
  label: string;
  /** Its recorded name when its words are built at runtime (`press-name`). */
  track?: string;
  /** For a moment it can't be pressed: a save out, offline. */
  disabled?: boolean;
  /**
   * The viewer can't change it: it is then "On" or "Off" as a fact, with a
   * lock whose word says why.
   */
  locked?: Lock;
};

const INKS = {
  rest: { on: "on", off: "offRest" },
  night: { on: "onNight", off: "offNight" },
  day: { on: "onDay", off: "offDay" },
} as const satisfies Record<PlateSide, object>;

/** What it is painted in, on the page or on a side of a plate. */
export const switchInk = (checked: boolean, side: PlateSide | null) => {
  const state = checked ? "on" : "off";
  return side ? INKS[side][state] : checked ? "on" : undefined;
};

/** A switch the viewer can't change, as the fact it is. */
export const lockedSwitch = (checked: boolean, lock: Lock) => ({
  why: typeof lock === "string" ? lock : null,
  children: checked ? LOCKED_WORDS.on : LOCKED_WORDS.off,
});

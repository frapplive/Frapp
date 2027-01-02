import type { ReactNode } from "react";
import type { ControlSize } from "../control-size/control-size";
import type { PlateSide } from "../stands-on/stands-on";

export type PickerPillSaid = {
  /** What is picked, in words; `null` while nothing is. */
  shown: string | null;
  /** What it says while nothing is picked: "Add a time". Left out, its label. */
  placeholder?: string;
  /**
   * What is being picked, for a screen reader: "Sort by". Inside a `Field`,
   * the field's label.
   */
  label?: string;
  /** A dot, a small face, a symbol before the value. */
  lead?: ReactNode;
  /** Dashed with a value: Frapp's guess, which nobody has picked (#7289). */
  dashed?: boolean;
  /** Edged in the warning tone: asked for, and still missing. */
  warn?: boolean;
  /** What it picks is on, as a quiet button's thing is: an event repeats. */
  on?: boolean;
  disabled?: boolean;
};

/** What it answers a pointer and a press in. */
type Used = "filled" | "dashed" | "night" | "day" | "dayDashed";

/**
 * What a pill says and wears, worked out once for both drawings. It is drawn
 * as the quiet button is, so a dropdown beside a button never differs from it
 * (#8315). With nothing picked it is the same pill, dashed, and says what
 * could be added in muted words (#6681).
 */
export function pickerPillOf(
  {
    shown,
    label,
    placeholder = label ?? "",
    dashed = false,
    warn = false,
    on = false,
    disabled = false,
  }: PickerPillSaid,
  {
    plate,
    size,
    invalid = false,
  }: {
    plate?: PlateSide | null;
    size: Extract<ControlSize, "chip" | "small" | "base" | "large">;
    invalid?: boolean;
  },
) {
  const empty = !shown;
  const words = shown || placeholder;
  const open = empty || dashed;
  const used: Used =
    plate === "day"
      ? open
        ? "dayDashed"
        : "day"
      : plate
        ? "night"
        : open
          ? "dashed"
          : "filled";
  const step = size === "small" ? undefined : size;
  const side = plate ?? undefined;
  return {
    empty,
    words,
    /** "Sort by, Name": what it picks, then what is picked. */
    name: label && label !== words ? `${label}, ${words}` : words,
    pill: {
      size: step,
      plate: side,
      dash: open ? (side ?? "page") : undefined,
      ink: plate ? undefined : empty ? "empty" : on ? "on" : undefined,
      edge: invalid ? "wrong" : warn ? "warn" : undefined,
    },
    inside: { size: step, plate: side },
    /** What it wears while it is used. */
    live: disabled
      ? {}
      : {
          hover: used === "day" || used === "dayDashed" ? undefined : used,
          press: used,
          open: used,
        },
  } as const;
}

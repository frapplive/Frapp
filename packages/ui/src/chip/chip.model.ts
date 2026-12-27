import type { ReactNode } from "react";

/** What a chip says, and what it is for. */
export type ChipProps = {
  label: string;
  /** What the label is a value of ("Type" before "Social"), said more quietly. */
  about?: string;
  /** How many the label stands for ("Alumni 62"), kept when a long one is cut. */
  count?: number | null;
  /** A small face, a symbol, a color. */
  lead?: ReactNode;
  /** `on` is the chapter's color, on a chip that is not pressed. */
  tone?: "on";
  /**
   * A role's own color (#7833), on its edge and its words. Not with `tone`,
   * `pressed` or `wrong`.
   */
  tint?: string | null;
  /** Makes it a button: a filter that turns on and off, or an `offer`. */
  onPress?: () => void;
  /** With `onPress`: whether it is on. */
  pressed?: boolean;
  /**
   * With `onPress`: the word a press does ("Add"), after a value that can be
   * picked. The chip is then the pill it is once picked.
   */
  offer?: string;
  /** Makes it a picked value: a pill with a cross that takes it away. */
  onRemove?: () => void;
  /** The cross's name: "Remove Jordan Ellis". Required with `onRemove`. */
  removeLabel?: string;
  /** A picked value with nothing to take away here: the pill, no cross. */
  fixed?: boolean;
  /** The picked value is wrong: an address that isn't one. */
  wrong?: boolean;
  /**
   * The name its presses are recorded under (#8313). A chip's words are
   * often a member's name or a filter's value, so they never are: an
   * unnamed chip is recorded unnamed.
   */
  track?: string;
};

/** What decides how a chip is drawn, worked out once for both drawings. */
const LIVE = { hover: "control", press: "control" } as const;
const AT_REST = { hover: undefined, press: undefined };

export function chipPicks({
  tone,
  onPress,
  pressed,
  offer,
  onRemove,
  fixed,
  wrong,
}: ChipProps) {
  const pill = Boolean(onRemove || offer || fixed);
  const presses = Boolean(onPress && !onRemove);
  return {
    presses,
    /** One that is picked keeps the chapter's color while it is pressed. */
    live: pressed ? AT_REST : LIVE,
    /** Something here can be pressed, so a finger needs room for it. */
    control: presses || pill,
    frame: {
      kind: pill ? "pill" : presses ? "toggle" : undefined,
      end: onRemove ? "cross" : undefined,
      tone: wrong ? "wrong" : pressed ? "held" : tone,
    },
  } as const;
}

/** A tint paints the edge and the words; `undefined` leaves the look's own. */
export const chipTint = ({ tint, wrong }: ChipProps) =>
  tint && !wrong
    ? { edge: { borderColor: tint }, words: { color: tint } }
    : undefined;

/** A pressed chip's whole name: "Alumni 62 Add". */
export const chipSays = ({ about, label, count, offer }: ChipProps) =>
  [about, label, count, offer]
    .filter((said) => said !== undefined && said !== null)
    .join(" ");

export const removeTrack = (track: string | undefined) =>
  track ? `${track}: remove` : "Remove chip";

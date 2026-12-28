import type { ReactElement, ReactNode } from "react";
import type { SymbolName } from "../symbol/symbol.model";

/** What leads a row. Required: a symbol on every row. */
export type MenuRowLead =
  | {
      /** Its symbol, by name. */
      icon: SymbolName;
      mark?: undefined;
    }
  | {
      icon?: undefined;
      /** A mark of the thing's own in its place: a chapter's crest, a stage's dot. */
      mark: ReactElement;
    };

/** What is in a row of what floats, and what that makes of it. */
type MenuRowWords = {
  /** What it does, or what it picks. Sentence case, no ellipsis. */
  label: string;
  /** A second, quieter line under the label. */
  detail?: string;
  /** A word or two at its end: the day a status lasts until. */
  hint?: string;
  /** Destroys something: red, and last. */
  danger?: boolean;
  /** Can't be done right now. */
  disabled?: boolean;
  /**
   * A row that is a choice or a toggle: `true` for the one chosen (or a
   * toggle that is on), `false` for one that isn't. Either way it is
   * announced as ticked or not; leave it out for a plain action.
   */
  checked?: boolean;
  /** There is something new behind it (What's new). */
  unread?: boolean;
  /** It opens somewhere else: an arrow at its end. */
  opens?: boolean;
};
export type MenuRowSaid = MenuRowLead & MenuRowWords;

/** The way back out of a list that took a menu's place, or on into one. */
export type MenuRowSteps = { steps?: "back" | "in" };

/** What there can be in a row of either kind, for the one body that draws it. */
export type RowSaid = MenuRowWords &
  MenuRowSteps & {
    icon?: SymbolName;
    mark?: ReactElement;
    /** As wide as it is: a dot, a face, a chapter's mark. */
    lead?: ReactNode;
    /** The name drawn as a mark of its own, which a reader hears as `label`. */
    wordmark?: ReactElement;
    /** Behind the reader: a task that is done. */
    quiet?: boolean;
    /** What tells its name apart, at its end: a title, who has it, a day. */
    after?: string;
    /** It is past its day, which a mark at its end says, before `after`. */
    late?: boolean;
    /** How many it holds: a role's members (#8315). */
    count?: number;
    /** A count that asks for something. */
    countTone?: "warn";
    /** The symbol of what it opens, at its end: a page's filters. */
    end?: SymbolName;
    /** The check's room is kept, so counts line up down the list. */
    keepsRoom?: boolean;
  };
/** A row that is one choice of several, which a symbol needn't lead. */
export type OptionSaid = Omit<RowSaid, "danger" | "unread" | "steps">;

/** Its name's own color: a person's, in their role's. */
export type MenuRowTint = { tint?: string };

/** What a row wears for what it is. */
export type MenuRowWorn = Pick<RowSaid, "danger" | "disabled" | "quiet"> & {
  /** Ticked in a list that stays open: filled until it is unticked. */
  picked?: boolean;
};

/** What a row wears, worked out once for both drawings. */
export function menuRowPicks({
  danger,
  disabled,
  steps,
  quiet,
  picked,
}: MenuRowWorn & MenuRowSteps) {
  const tone = disabled ? "off" : danger ? "danger" : undefined;
  return {
    row: {
      tone: tone ?? (quiet ? "quiet" : undefined),
      picked: picked ? "row" : undefined,
    },
    symbol: { tone },
    label: { head: steps === "back" ? "back" : undefined },
    /** What it wears while it is used. One that can't be done answers nothing. */
    live: disabled ? {} : ({ lit: "row", press: "row", open: "row" } as const),
  } as const;
}

/** The symbols at its end, in order. */
export const menuRowEnds = ({
  checked,
  opens,
  end,
  steps,
}: Pick<RowSaid, "checked" | "opens" | "end"> & MenuRowSteps): SymbolName[] => [
  ...(checked ? (["check"] as const) : []),
  ...(steps === "in" ? (["open"] as const) : opens ? (["opens"] as const) : []),
  ...(end ? [end] : []),
];

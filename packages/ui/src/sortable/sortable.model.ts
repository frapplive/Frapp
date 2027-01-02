import type { ReactNode } from "react";
import type { MenuEntry } from "../menu/menu.model";

/** One row of a list a person puts in order, whichever side draws it. */
export type SortableRowSaid = {
  /** Stable across moves: the row's thing's id. */
  key: string;
  /** The row's name for its grip, its moves and its menu: its words. */
  label: string;
  title: string;
  /** In place of the title: a `Checkbox` whose words are the title. */
  titleControl?: ReactNode;
  /** Before the title: a marker, a chip. */
  lead?: ReactNode;
  /** 1 is a sub-item, one step in under the row above. */
  depth?: 0 | 1;
  /** Done or put off: grey, and struck through when `struck`. */
  quiet?: boolean;
  struck?: boolean;
  /** The name of a thing, in a list row's own weight: a stage, not a line of text. */
  strong?: boolean;
  /** The row's menu, by its "..." and a right click or a long press. */
  menu?: readonly MenuEntry[];
  /** At the trailing edge: the one action done most. */
  trailing?: ReactNode;
  /** Stays where it is, with no grip, among rows that move. */
  fixed?: boolean;
  /**
   * The one-place moves it offers, for a list whose rows move only among some
   * of the others; without it, all but past the ends.
   */
  steps?: { up: boolean; down: boolean };
};

export type SortableProps<Row extends SortableRowSaid> = {
  /** The list's name, for a screen reader: "Agenda items". */
  label: string;
  /** What its drags are recorded under, when the label is the chapter's own word. */
  track?: string;
  rows: readonly Row[];
  /** Draw the grips: the person may reorder this list. */
  movable: boolean;
  /** The grips and menus show but wait (a write is out). */
  waiting?: boolean;
  /**
   * A drop: the row at `from` onto `to`'s place. Answers what a screen reader
   * hears, for a list that may put it elsewhere (`""` when something else says
   * it, as a toast does), or `false` when it doesn't go there. With no answer,
   * it says where `to` is.
   */
  onMove: (from: number, to: number) => string | false | void;
  /**
   * One place up or down without a drag, for a list whose rows move in groups
   * (a parent with its sub-items). Answers as `onMove` does.
   */
  onStep?: (index: number, direction: "up" | "down") => string | false;
  /** After the rows, inside the group: its `AddLine`. */
  children?: ReactNode;
};

/** What a row's parts are picked to be. */
export const sortablePicks = (
  { quiet, struck, strong }: SortableRowSaid,
  /** Nothing stands before its words, and nothing after. */
  { first, last }: { first: boolean; last: boolean },
) =>
  ({
    main: {
      start: first ? "inset" : undefined,
      end: last ? "inset" : undefined,
    },
    title: {
      ink: quiet ? "quiet" : undefined,
      line: struck ? "struck" : undefined,
      weight: strong ? "strong" : undefined,
    },
  }) as const;

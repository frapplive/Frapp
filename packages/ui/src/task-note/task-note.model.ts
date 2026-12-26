import type { ReactNode } from "react";
import type { BoxState } from "../box/box.model";
import type { LabelWord } from "../label/label.model";
import type { Around, Slot } from "../look/slot";

/** `At` is what a part wears: its classes on web, its style on the phone. */
export type TaskNoteProps<At> = {
  /** The box you tick when it is yours to do. */
  box?: BoxState | null;
  /** The press over that box, which is the caller's. */
  over?: ReactNode;
  name: Slot<At>;
  /** The name is being written: it has a line under it to write on. */
  writing?: boolean;
  /** "Due tomorrow at 5 PM". */
  due?: string | null;
  /** Its due line is in rust. */
  urgent?: boolean;
  /** Past its day: the note is peach. */
  late?: boolean;
  /** Who gave it, or may take it: "Given by you". */
  by?: string | null;
  /** What can be done with it, at the note's top corner. */
  menu?: ReactNode;
  /** What it is about. */
  about?: Slot<At> | null;
  /** What it is, in a word each. */
  labels?: readonly LabelWord[];
  /** What was asked about its day, and answered. */
  lines?: readonly { text: string; bad: boolean }[];
  /** Its steps, `NoteStep` each, under a line across the note. */
  children?: ReactNode;
};

export const taskNotePicks = ({
  late = false,
  urgent = false,
  menu,
  writing,
}: Pick<TaskNoteProps<unknown>, "late" | "urgent" | "menu" | "writing">) =>
  ({
    paper: late ? "peach" : "sheet",
    due: urgent ? "bad" : undefined,
    corner: menu ? "menu" : undefined,
    field: writing ? "name" : undefined,
  }) as const;

export type NoteStepProps<At> = {
  /**
   * A box to tick, or ticked; a bullet, on a note nobody has taken; or the
   * plus before one still to write.
   */
  step: BoxState | "bullet" | "add";
  /** Theirs to see, not to tick: its box is faint. */
  held?: boolean;
  words: Slot<At>;
  /** The press over the step, which is the caller's. */
  over?: ReactNode;
  /** The press that takes it off, around its cross. */
  remove?: Around;
};

export const GLYPHS = {
  view: "0 0 24 24",
  plus: "M12 5V19M5 12H19",
  cross: "M7 7L17 17M17 7L7 17",
  width: 2,
} as const;

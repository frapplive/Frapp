import type { ReactNode } from "react";
import type { BoxState } from "../box/box.model";
import type { Detail } from "../detail/detail.model";
import type { LabelWord } from "../label/label.model";
import type { Around, Slot } from "../look/slot";

/**
 * Whose a task is, on its card's cream end: the box you tick when it is yours,
 * a dashed one when it is anyone's, and else a face, or what kind of thing it
 * is. A press over it is the caller's.
 */
type Stub = {
  box?: BoxState | "free" | null;
  lead?: ReactNode;
};

export type TaskCardProps = Stub & {
  title: ReactNode;
  /** When it is wanted, or who is asking: "Due today at 5 PM". */
  line?: string;
  /** Past its day. */
  late?: boolean;
  /** What else there is to say of it, on one still being offered. */
  details?: readonly Detail[];
  /** The word on its button: "Claim". The caller's press lies over it. */
  take?: string;
  /** It can't be taken right now. */
  held?: boolean;
  /** What stands at its far end: the faces of who has it. */
  end?: ReactNode;
  /** Room at its far end for the ⋯ the caller lays over it. */
  corner?: "menu";
  /** One in a sidebar. */
  small?: boolean;
};

/** What decides how a card is drawn, worked out once for both drawings. */
export const taskCardPicks = ({
  box,
  late = false,
  corner,
  small = false,
}: TaskCardProps) =>
  ({
    size: small ? "small" : undefined,
    // One ticked a moment ago is no longer late, whatever its line still says.
    line: late && box !== "done" ? "late" : undefined,
    state: box === "done" ? "done" : undefined,
    corner,
  }) as const;

/** `At` is what a part wears: its classes on web, its style on the phone. */
export type OpenedTaskProps<At> = Stub & {
  /** The press over its box, which is the caller's. */
  over?: ReactNode;
  name: Slot<At>;
  /** The name is being written: it has a line under it to write on. */
  writing?: boolean;
  /** "Due tomorrow at 5 PM". */
  due?: string | null;
  /** Past its day, or about to be. */
  late?: boolean;
  /** Who gave it, or may take it: "Given by you". */
  by?: string | null;
  /** What can be done with it, at the card's top corner. */
  menu?: ReactNode;
  /** What it is about. */
  about?: Slot<At> | null;
  /** What it is, in a word each. */
  labels?: readonly LabelWord[];
  /** What was asked about its day, and answered. */
  asked?: readonly { text: string; bad: boolean }[];
  /** Its steps, `TaskStep` each, under a line across the card. */
  children?: ReactNode;
};

export const openedTaskPicks = ({
  late = false,
  menu,
  writing,
}: Pick<OpenedTaskProps<unknown>, "late" | "menu" | "writing">) =>
  ({
    line: late ? "late" : undefined,
    corner: menu ? "menu" : undefined,
    field: writing ? "name" : undefined,
  }) as const;

/** One still to be made, set where it stands: what, then who and by when. */
export type WrittenTaskProps<At> = {
  /** Whose it will be. */
  lead?: ReactNode;
  title: Slot<At>;
  /** What is known of it already. */
  line?: string | null;
  /** What can be done with it, at the card's top corner. */
  menu?: ReactNode;
  /** What is set on it, a pill each. */
  children?: ReactNode;
};

export type TaskStepProps<At> = {
  /**
   * A box to tick, or ticked; a bullet, on a task nobody has taken; or the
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

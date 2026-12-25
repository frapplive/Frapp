import type { ReactNode } from "react";

export type NoteProps = {
  title: ReactNode;
  /** When it is wanted, or who is asking: "Due today at 5 PM". */
  line?: string;
  /** Past its day: peach paper, and its line in rust. */
  late?: boolean;
  /**
   * A task has a box to tick. What a tick does is the caller's, whose own
   * press lies over the box.
   */
  box?: "open" | "done";
  /** What it is, before a note with no box: a symbol, or a face. */
  lead?: ReactNode;
  /**
   * The word on the button along its foot, on what anyone may take: "Claim".
   * The caller's own press lies over it.
   */
  take?: string;
  /** It can't be taken right now. */
  held?: boolean;
  /** A strip on its own, a square beside another, or one in a sidebar. */
  size?: "strip" | "square" | "small";
};

/** What decides how a note is drawn, worked out once for both drawings. */
export function notePicks({
  late = false,
  box,
  take,
  held = false,
  size = "strip",
}: NoteProps) {
  return {
    size,
    // What is yours to do is yellow; what somebody else asks is a white slip.
    paper: late ? "peach" : box ? "yellow" : "sheet",
    line: late ? "late" : undefined,
    state: box === "done" ? "done" : undefined,
    foot: take ? (held ? "held" : "open") : undefined,
    // What anyone may take says who may and by when, which can be long.
    titleLines: size === "square" ? 4 : take ? 3 : 2,
    lines: take ? 3 : 2,
  } as const;
}

export type NoteSize = "strip" | "square";

/** One note has the whole width, and more stand side by side. */
export const noteSize = (count: number): NoteSize =>
  count === 1 ? "strip" : "square";

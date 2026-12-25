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
  /** A strip on its own, a square beside another, or one in a sidebar. */
  size?: "strip" | "square" | "small";
  /** Laid by hand, a little to one side. */
  lean?: "left" | "right";
};

/** What decides how a note is drawn, worked out once for both drawings. */
export function notePicks({
  late = false,
  box,
  size = "strip",
  lean,
}: NoteProps) {
  return {
    size,
    lean,
    // What is yours to do is yellow; what somebody else asks is a white slip,
    // clipped on.
    paper: late ? "peach" : box ? "yellow" : "sheet",
    line: late ? "late" : undefined,
    state: box === "done" ? "done" : undefined,
    clipped: !box && size !== "small",
    ticked: box === "done",
  } as const;
}

/** How a note lies among others: a strip on its own, or a square beside one. */
export type NoteLay = { size: "strip" | "square"; lean?: "left" | "right" };

/** By hand: one of a pair is off square, and not always the same one. */
const LEANS = ["left", undefined, undefined, "right"] as const;

/** How the note at `at` of `count` lies. */
export function layOf(at: number, count: number): NoteLay {
  if (count === 1) return { size: "strip" };
  return { size: "square", lean: LEANS[at % LEANS.length] };
}

/** A box, a tick, a folded corner and a paper clip, drawn by hand. */
export const DRAWN = {
  box: {
    view: "0 0 28 28",
    line: "M5.4 3.6C11 2.6 18 2.7 23.3 3.7C25 9.6 25.2 17.6 24.2 24C18 25.3 10 25.2 4.3 24.3C2.9 18 3.2 9.4 5.4 3.6Z",
    lineWidth: 2.6,
    tick: "M8 14.6L12.8 20L23.6 6.4",
    tickWidth: 3.8,
  },
  fold: { view: "0 0 20 20", face: "M4 0H20L0 20V4A4 4 0 0 1 4 0Z" },
  clip: {
    view: "0 0 16 32",
    wire: "M12.4 9V24.4A4.7 4.7 0 0 1 3 24.4V6.4A3.4 3.4 0 0 1 9.8 6.4V22.6A1.4 1.4 0 0 1 7 22.6V9",
    width: 1.8,
  },
} as const;

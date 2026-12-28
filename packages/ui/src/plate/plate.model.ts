import type { ReactNode } from "react";
import { plateOf } from "@repo/theme/paper";
import type { Around, Slot } from "../look/slot";

/** `At` is what a part wears: its classes on web, its style on the phone. */
export type PlateProps<At> = {
  /** The color of what it is about, any at all: a chapter's, a role's. */
  color: string;
  /** What the name is, where the name alone doesn't say: "Semester ending". */
  over?: string;
  name: Slot<At>;
  /** The name can be typed over: it has a line under it to write on. */
  writing?: boolean;
  /** Before the name: a chapter's crest. */
  lead?: ReactNode;
  /** After it: a switch, a pick. */
  end?: ReactNode;
  /** What is set about it, a `PlateRow` each, with a line between two. */
  children?: ReactNode;
};

export type PlateRowProps<At> = {
  label: string;
  /** What is wrong with it, or what else there is to know, under the label. */
  note?: string | null;
  value?: Slot<At>;
  /** What changes it, in the value's place or after it: a switch, a pick. */
  children?: ReactNode;
  /** Wraps the row in what a press on it does. */
  around?: Around;
};

/** Something set into the plate: an address to copy, a photo to add. */
export type PlateTileProps = {
  words: string;
  /** Before them: what kind of thing it is. */
  lead?: ReactNode;
  /** Under it, how long it holds: "Works until Saturday, January 2". */
  line?: string;
  /** What copies it or takes it off, or that it is required. */
  end?: ReactNode;
  /** Wraps the tile in what a press on it does. */
  around?: Around;
};

/** One line of a list that opens the plate. */
export type SmallPlateProps = {
  color: string;
  /** On its bright end: a chapter's crest. */
  lead: ReactNode;
  name: string;
  /** "Westfield University". */
  line?: string | null;
  /** At its end: the arrow of what opens. */
  end?: ReactNode;
};

/** What a plate is cut from, worked out once for both drawings. */
export function plateCut(color: string, writing = false) {
  const { stub, near, far, ink } = plateOf(color);
  return {
    stub,
    near,
    /** What a control on its colored end stands on (`PlateSide`). */
    side: ink === "dark" ? "day" : "night",
    /** The dark part, lit from its near side as a ticket's is. */
    light: `linear-gradient(90deg, ${near}, ${far})`,
    picks: { ink, field: writing ? "name" : undefined },
  } as const;
}

/** Who gives way in a row: its label to a control, a long value to its label. */
export const rowPicks = (value: unknown) =>
  ({ end: value ? "value" : "control" }) as const;

import type { ReactNode } from "react";
import type { TicketColour } from "@repo/theme/paper";
import type { PictureName } from "@repo/theme/pictures";
import type { LabelWord } from "../label/label.model";
import type { Around, Slot } from "../look/slot";

/** `At` is what a part wears: its classes on web, its style on the phone. */
export type EventTicketProps<At> = {
  /** The event type's color, or none. */
  color: TicketColour;
  /** The thing drawn on it; none until a new event has a type. */
  picture?: PictureName | null;
  name: Slot<At>;
  /** The name is being written: it has a line under it to write on. */
  writing?: boolean;
  /** What can be done with it, at the ticket's top corner. */
  menu?: ReactNode;
  /** "Today, Saturday, December 26", or "Now, until 8:30 PM". */
  day?: string | null;
  /** "7:00 – 8:30 PM". */
  time?: string | null;
  place?: Slot<At> | null;
  /**
   * Who is here, or came: "14 of 23 here", and how far along that is, from 0
   * to 1. `"coming"` while it is still being read, or `"comingShare"` when it
   * will have a share: either has the room of what lands.
   */
  count?:
    { words: string; share?: number | null } | "coming" | "comingShare" | null;
  /** What is happening to it right now: "Recording". */
  mark?: string | null;
  /** What it is, in a word each. */
  labels?: readonly LabelWord[];
  /** What it is about. */
  about?: Slot<At> | null;
  /** Under a line across the sheet: who posted its minutes. */
  foot?: string | "coming" | null;
  /** Under that: who can read them, or `"coming"` with the room of a pill. */
  readers?: ReactNode;
  /** What a new event has on its sheet in place of the rest. */
  children?: ReactNode;
  /** What a press on when it is does, which is the caller's. */
  around?: { when?: Around };
};

export function eventTicketPicks({
  color,
  picture,
  menu,
  writing,
}: Pick<EventTicketProps<unknown>, "color" | "picture" | "menu" | "writing">) {
  return {
    color,
    corner:
      picture && menu
        ? "both"
        : picture
          ? "picture"
          : menu
            ? "menu"
            : undefined,
    field: writing ? "name" : undefined,
  } as const;
}

/** Who is here as either drawing has it: its words, and how far along. */
export function countRead(count: EventTicketProps<unknown>["count"]) {
  if (typeof count === "string")
    return {
      coming: true,
      said: null,
      share: count === "comingShare" ? 0 : null,
    };
  return {
    coming: false,
    said: count?.words ?? null,
    share: count?.share ?? null,
  };
}

/** A share as a width, never past either end. */
export const wide = (share: number) =>
  `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%` as const;

/**
 * The strip a ticket tears along, across it: half a circle bitten out of each
 * edge, drawn as the paper left above and below it, so what shows through is
 * whatever the ticket lies on.
 */
export const TEAR_ACROSS = {
  box: "0 0 8 16",
  left: {
    end: "M0 0H8V8A8 8 0 0 0 0 0Z",
    sheet: "M0 16H8V8A8 8 0 0 1 0 16Z",
  },
  right: {
    end: "M8 0H0V8A8 8 0 0 1 8 0Z",
    sheet: "M8 16H0V8A8 8 0 0 0 8 16Z",
  },
  holes: "5 5",
} as const;

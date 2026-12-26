import type { ReactNode } from "react";
import { dotOf, type TicketColour } from "@repo/theme/paper";

export type PaperChipProps = {
  word: string;
  /** An event type's color: a dot before the word, or the pill once picked. */
  color?: TicketColour;
  picked?: boolean;
  /** A role's own color, which a chapter picks; `null` is the plain dot. */
  roleColor?: string | null;
  /** Before the word in the dot's place: who may read something. */
  lead?: ReactNode;
  /** After the word: the mark of one that opens a pick. */
  end?: ReactNode;
  size?: "small";
  /** On a ticket's dark, not on a sheet. */
  on?: "ticket";
};

/** What decides how a chip is drawn, worked out once for both drawings. */
export function chipPicks({
  color,
  picked = false,
  roleColor,
  lead,
  size,
  on,
}: PaperChipProps) {
  return {
    size,
    // One that is picked has its type's own bright color behind its word.
    on: picked ? undefined : on,
    color,
    fill: picked ? (color ?? "plain") : undefined,
    dotted:
      !picked && !lead && (color !== undefined || roleColor !== undefined),
  } as const;
}

/** A role's dot on paper; `undefined` leaves the look's own. */
export const roleDot = (color: string | null | undefined) =>
  color ? { backgroundColor: dotOf(color) } : undefined;

export const CHECK = {
  view: "0 0 24 24",
  line: "M5 12.5L9.5 17L19 7",
  width: 3,
} as const;

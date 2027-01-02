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
  /**
   * After the word: the mark of one that opens a pick. Its word takes a second
   * line before it ends in an ellipsis, where a plain pill's takes all it needs.
   */
  end?: ReactNode;
  size?: "small";
};

/** What decides how a chip is drawn, worked out once for both drawings. */
export function chipPicks({
  color,
  picked = false,
  roleColor,
  lead,
  size,
}: PaperChipProps) {
  return {
    size,
    state: picked ? "picked" : undefined,
    color,
    fill: picked ? (color ?? "plain") : undefined,
    dotted:
      !picked && !lead && (color !== undefined || roleColor !== undefined),
  } as const;
}

/** A role's dot; `undefined` leaves the look's own. */
export const roleDot = (color: string | null | undefined) =>
  color ? { backgroundColor: dotOf(color) } : undefined;

export const CHECK = {
  view: "0 0 24 24",
  line: "M5 12.5L9.5 17L19 7",
  width: 3,
} as const;

import type { ReactNode } from "react";
import type { eventTypeColor } from "@repo/theme/tokens";

/** An event type's colour, or `"plain"` where it has none. */
export type EventStripe = keyof typeof eventTypeColor | "plain";

export type ChatCardProps = {
  /** An event's stripe down the left. Polls and tasks have no stripe. */
  stripe?: EventStripe;
  /** The card is a list of rows, which bring their own room. */
  flush?: boolean;
  children: ReactNode;
};

/** The most lines a card gives words, by name. */
export const CARD_LINES = { one: 1, two: 2, three: 3 } as const;

export type CardLineProps = {
  /** How far under what is over it; none where that brings its own room. */
  over?: "near" | "clear" | "far";
  /** In a row: `fills` what is left of it, `gives` way to what is beside it. */
  place?: "fills" | "gives";
  /** `words` in the ink of the card's own; `done`, a yes already given. */
  ink?: "words" | "done";
  /** The most lines it takes, for words a member wrote. */
  lines?: keyof typeof CARD_LINES;
  children: ReactNode;
};

/** What decides how the card is drawn, worked out once for both drawings. */
export function chatCardPicks({
  stripe,
  flush = false,
}: Pick<ChatCardProps, "stripe" | "flush">) {
  return {
    holds: flush ? "rows" : stripe ? "striped" : "words",
    stripe,
  } as const;
}

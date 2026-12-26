import type { ReactNode } from "react";

export type Detail = {
  /** The app's own sign for it, small and in the card's muted ink. */
  icon: ReactNode;
  /** "5 points", "Needs a photo". */
  words?: string;
  /** What it was, struck, and what it would be: a change still to be made. */
  was?: string | null;
  now?: string | null;
  /** A description, which has a line of its own. */
  long?: boolean;
};

export type DetailsProps = {
  details: readonly Detail[];
  /** On a ticket's color, not on a task's charcoal. */
  on?: "ticket";
};

/** One of its keys: a card never says the same thing twice. */
export const detailKey = ({ words, was, now }: Detail) =>
  [words, was, now].join("|");

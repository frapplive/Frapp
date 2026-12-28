import type { ReactNode } from "react";

/** A card, and what a press on all of it is. What the press does is the caller's. */
export type CardPressProps = {
  /** What its press is recorded under. */
  track?: string;
  /** All the card says, in one line. */
  label?: string;
  /** The corners of the card under it; a card's own when left out. */
  corners?: "control" | "tile" | "chip";
  /** `current` is open beside the list or was linked to; `picked`, one of a few. */
  ring?: "current" | "picked";
  /** It lights under the pointer: a part of a page that isn't cut from paper. */
  lights?: boolean;
  /** As tall as what holds it: one of a line of cards. */
  fills?: boolean;
  children: ReactNode;
};

import type { CardPressProps } from "./card-press.model";

/** Every way a press lies on a card. */
export const cardPressStates: Record<
  string,
  Omit<CardPressProps, "children">
> = {
  "a card": { track: "A card", label: "Set up tables" },
  "one of smaller corners": { label: "Chapter meeting", corners: "control" },
  "a line of a card": { label: "Aye, 21", corners: "tile" },
  "a word of a card": { label: "Stage, Bid", corners: "chip" },
  "the one open beside the list": {
    label: "Set up tables",
    ring: "current",
  },
  "the one picked": { label: "Sunday, December 6", ring: "picked" },
};

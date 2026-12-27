import type { SymbolName, SymbolSize } from "./symbol.model";

export const SYMBOL_STATES: {
  state: string;
  props: { name: SymbolName; size: SymbolSize };
  /** How far across, by the name of its token. */
  across:
    "iconBadge" | "iconSmall" | "icon" | "iconLarge" | "iconBack" | "faceLarge";
}[] = [
  {
    state: "in a face's corner",
    props: { name: "mention", size: "badge" },
    across: "iconBadge",
  },
  {
    state: "in a line of small words",
    props: { name: "lock", size: "small" },
    across: "iconSmall",
  },
  {
    state: "in a row",
    props: { name: "calendar", size: "regular" },
    across: "icon",
  },
  {
    state: "over a few words",
    props: { name: "gif", size: "large" },
    across: "iconLarge",
  },
  {
    state: "the way back",
    props: { name: "back", size: "back" },
    across: "iconBack",
  },
  {
    state: "a kept favorite, filled, over an answer",
    props: { name: "starred", size: "answer" },
    across: "faceLarge",
  },
];

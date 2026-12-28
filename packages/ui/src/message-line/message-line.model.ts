import type { SymbolName } from "../symbol/symbol.model";

/** What can be done about it, as a word: "Retry", "Make it an event". */
export type MessageLineAction = {
  label: string;
  /** The name its presses are recorded under, for words made as it runs. */
  track?: string;
  /** It throws something away: red. */
  danger?: boolean;
  /** Under way: greyed, and a press does nothing. */
  pending?: boolean;
  /** It goes somewhere. */
  opens?: boolean;
  onPress: () => void;
};

export type MessageLineProps<Action = MessageLineAction> = {
  /** What it is about, before the words; `good` for something done. */
  symbol?: SymbolName;
  symbolInk?: "good";
  /** `bad` for what went wrong. */
  ink?: "bad";
  /** None where the actions say it all. */
  says?: string | null;
  /** Said after the words, to a screen reader alone. */
  spoken?: string;
  actions?: readonly Action[];
  /** An X at the end, for an offer. */
  dismiss?: { label: string; onPress: () => void } | null;
  /** Under the viewer's own bubble, at its side. */
  own?: boolean;
};

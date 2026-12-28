import type { CardWords } from "@repo/chat-core/cards";
import type { ReactNode } from "react";
import type { eventTypeColor } from "@repo/theme/tokens";
import type { SymbolName } from "../symbol/symbol.model";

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
export const CARD_LINES = { two: 2, three: 3 } as const;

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

export type CardFootProps = {
  /** What the card opens, at the end of the line. */
  end?: ReactNode;
  /** None where it is the first thing in its part. */
  over?: "near" | null;
  children: ReactNode;
};

/** What someone did, in runs of words. */
export type CardSentenceProps = { says: readonly CardWords[] };

/** How something stands, in its color: approved, rejected, waiting. */
export type CardState = { words: string; ink: "good" | "bad" | "warn" };

export type CardThingProps = {
  symbol: SymbolName;
  /** Read, still being read, not this reader's to open, or gone. */
  read: "ok" | "loading" | "hidden" | "removed";
  /** Its first read is out: bars stand where its name and its line will. */
  coming?: boolean;
  type?: string;
  title: string;
  line?: string | null;
  /** What opens it. */
  end?: ReactNode;
};
/** The ink of a shared thing's title. */
export const THING_INK = {
  ok: undefined,
  loading: "faint",
  hidden: "quiet",
  removed: "quiet",
} as const;

export type CardHeadProps = {
  symbol: SymbolName;
  title: string;
  count?: number | null;
};
export type CardPartProps = {
  /** It holds rows, which bring their own room. */
  rows?: boolean;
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

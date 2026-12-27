import {
  LOCKED_WORDS,
  STATUS_WORDS,
  type StatusSymbolName,
} from "@repo/validation";
import type { HoverWordSaid } from "../hover-word/hover-word.model";
import type { SymbolName, SymbolSize } from "../symbol/symbol.model";

/**
 * A mark whose word is a hover, a focus or a tap away (Paul, 2026-12-14:
 * "Maybe it's an icon, that you hover over and you see something"), in place
 * of a caption under the row. It is a button only so a keyboard and a finger
 * reach the word and a screen reader reads it as the mark's name: a press
 * changes nothing.
 */
export type WordMark = HoverWordSaid & {
  symbol?: SymbolName;
  size?: SymbolSize;
  /** In place of a symbol. */
  status?: StatusSymbolName;
  /** The few characters drawn beside it, when the symbol alone can't say it. */
  label?: string;
  tone?: "quiet" | "gold";
};

const ABOUT_SYMBOLS = {
  about: "details",
  lock: "lock",
  // Who else sees a value: a birthday only you see.
  hidden: "hide",
  // A tool that runs on the web only.
  web: "web",
} as const satisfies Record<string, SymbolName>;

export type AboutMarkProps = {
  word: string;
  mark?: keyof typeof ABOUT_SYMBOLS;
  /** What it stands beside: a page's own name wants a larger one. */
  beside?: "value" | "title";
};

/** A fact about a setting, beside it. */
export const aboutMark = ({
  word,
  mark = "about",
  beside,
}: AboutMarkProps): WordMark => ({
  word,
  // The i opens help a person asked for, so its words may be a sentence.
  verbatim: mark === "about",
  symbol: ABOUT_SYMBOLS[mark],
  ...(beside === "title"
    ? { size: "regular", tone: "quiet" }
    : { size: "small" }),
});

export type LockMarkProps = {
  /** Why it can't be changed: "Your rank or higher". */
  why?: string | null;
};

/** The lock alone, after a value or a row's title. */
export const lockMark = ({ why }: LockMarkProps): WordMark =>
  aboutMark({ mark: "lock", word: why || LOCKED_WORDS.why });

export type FactSymbolProps = {
  symbol: SymbolName;
  word: string;
  label?: string;
  tone?: "quiet" | "gold";
};

/** What is so about a thing and can't be changed here: a suggestion's state. */
export const factSymbol = ({
  tone = "quiet",
  ...said
}: FactSymbolProps): WordMark => ({ ...said, tone, size: "regular" });

export type StatusSymbolProps = {
  status: StatusSymbolName;
  /** The screen's own word for it, in place of the status's: "Here". */
  word?: string;
  /** A second, quieter line: "Luke Anders · Monday, November 2". */
  detail?: string;
};

/** How something stands. `late` and `waiting` are one clock: the word tells them apart. */
export const statusSymbol = ({
  status,
  word = STATUS_WORDS[status],
  detail,
}: StatusSymbolProps): WordMark => ({ status, word, detail });

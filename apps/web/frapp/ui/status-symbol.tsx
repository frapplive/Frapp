"use client";

import { STATUS_WORDS, type StatusSymbolName } from "@repo/validation";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";
import { S } from "./symbol";

/**
 * Status as a symbol, with its word on hover, focus or tap: a
 * green check circle, a yellow clock, a grey dash, a red cross, two yellow
 * overlapping circles. Never a text pill.
 *
 * `late` is the same yellow clock as `waiting` (R7Phones' Late is R9bHours'
 * Waiting for approval), and the word is what tells them apart. `duplicate`
 * is the one with no ring round it: its two circles are the picture (#5985). The word defaults to the status's own; a screen passes
 * its better one ("Here", "Approved", "Missed", "Not approved") and may add a
 * quieter line under it (who and when).
 *
 * It is a button so the word is reachable by keyboard and by touch, and so a
 * screen reader reads the word, not a colour.
 */
const STATUS_GLYPHS: Readonly<
  Record<Exclude<StatusSymbolName, "duplicate">, string>
> = {
  done: "M8 12.4l2.8 2.8L16 9.6",
  waiting: "M12 7.5V12l3 2",
  late: "M12 7.5V12l3 2",
  excused: "M8 12h8",
  absent: "M9 9l6 6M15 9l-6 6",
};

const STATUS_COLOR_CLASSES: Readonly<Record<StatusSymbolName, string>> = {
  done: "fr:text-ok",
  waiting: "fr:text-warn",
  late: "fr:text-warn",
  excused: "fr:text-text-faint",
  absent: "fr:text-bad",
  duplicate: "fr:text-warn",
};

const GLYPH_SIZE_CLASSES = {
  regular: "fr:size-icon",
  /** Beside a line set larger than a row's title. */
  large: "fr:size-icon-large",
  /** In a face's corner badge, as tall as its type. */
  badge: undefined,
} as const;

/**
 * The status's picture alone, in its colour, for where its word is already
 * written beside it ("Passed" on a vote's page) or read with the row it is
 * in. Anywhere else it is a `StatusSymbol`, which carries the word.
 */
export function StatusGlyph({
  status,
  size = "regular",
}: {
  status: StatusSymbolName;
  size?: keyof typeof GLYPH_SIZE_CLASSES;
}) {
  const className = cn(
    "fr:shrink-0",
    GLYPH_SIZE_CLASSES[size],
    STATUS_COLOR_CLASSES[status],
  );
  if (status === "duplicate") {
    return (
      <S.possibleDuplicate
        aria-hidden="true"
        size="1em"
        className={className}
      />
    );
  }
  return (
    <svg
      aria-hidden="true"
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="9" />
      <path d={STATUS_GLYPHS[status]} />
    </svg>
  );
}

export function StatusSymbol({
  status,
  word,
  detail,
  className,
}: {
  status: StatusSymbolName;
  /** The screen's own word for it, in place of the status's default. */
  word?: string;
  /** A second, quieter line: "Luke Anders · Monday, November 2". */
  detail?: string;
  className?: string;
}) {
  const shown = word ?? STATUS_WORDS[status];
  return (
    <HoverWord word={shown} detail={detail}>
      <button
        type="button"
        aria-label={detail ? `${shown}. ${detail}` : shown}
        data-status={status}
        className={cn(
          "fr:grid fr:size-status-button fr:shrink-0 fr:cursor-default fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0",
          FOCUS_CLASS,
          REACH_CLASS,
          className,
        )}
      >
        <StatusGlyph status={status} />
      </button>
    </HoverWord>
  );
}

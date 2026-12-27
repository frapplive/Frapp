"use client";

import { StatusGlyph } from "@repo/ui/web/status";
import { STATUS_WORDS, type StatusSymbolName } from "@repo/validation";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";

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

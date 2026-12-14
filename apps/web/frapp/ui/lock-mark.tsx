"use client";

import { EyeOff, Lock } from "lucide-react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { HoverWord } from "./hover-word";

/**
 * Why a value can't be changed here, or who sees it, as a small symbol with
 * its word on hover, focus or tap (#7898; principle 7): a lock beside a name
 * the chapter set or a role out of reach, an eye struck through beside a
 * birthday only you see. Never a "Your role can't…" sentence and never a
 * greyed field: the value beside it is plain text.
 *
 * A button, like `StatusSymbol`, so the word is reachable by keyboard and by
 * touch and a screen reader reads it.
 */
export function LockMark({
  word,
  symbol = "lock",
  className,
}: {
  /** The reason, or who sees it: "Set by your chapter", "Only you". */
  word: string;
  symbol?: "lock" | "hidden";
  className?: string;
}) {
  return (
    <HoverWord word={word}>
      <button
        type="button"
        aria-label={word}
        className={cn(
          "fr:inline-grid fr:size-status-button fr:shrink-0 fr:cursor-default fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-faint",
          FOCUS_CLASS,
          className,
        )}
      >
        {symbol === "hidden" ? (
          <EyeOff aria-hidden="true" className="fr:size-icon-small" />
        ) : (
          <Lock aria-hidden="true" className="fr:size-icon-small" />
        )}
      </button>
    </HoverWord>
  );
}

"use client";

import { Info, Lock, type LucideIcon } from "lucide-react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { HoverWord } from "./hover-word";

const MARKS: Readonly<Record<"about" | "lock", LucideIcon>> = {
  about: Info,
  lock: Lock,
};

/**
 * A fact about a setting as a small symbol beside it, its words on hover,
 * focus or a tap (#7899 row 18; Paul, 12-14: "Maybe it's an icon, that you
 * hover over and you see something"), in place of a caption sentence under
 * the row. `about` is an i in a circle; `lock` is what a setting the
 * viewer can't change right now says why with. The phone's is
 * `apps/mobile/frapp/ui/about-mark.tsx`.
 *
 * It is a button, as `StatusSymbol` is, so the words are reachable by
 * keyboard and touch, and a screen reader reads them as its name.
 */
export function AboutMark({
  word,
  mark = "about",
  className,
}: {
  word: string;
  mark?: keyof typeof MARKS;
  className?: string;
}) {
  const Glyph = MARKS[mark];
  return (
    <HoverWord word={word}>
      <button
        type="button"
        aria-label={word}
        data-mark={mark}
        className={cn(
          "fr:grid fr:size-status-button fr:shrink-0 fr:cursor-default fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-faint",
          FOCUS_CLASS,
          className,
        )}
      >
        <Glyph aria-hidden="true" className="fr:size-icon-small" />
      </button>
    </HoverWord>
  );
}

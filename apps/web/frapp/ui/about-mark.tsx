"use client";

import { S, type SymbolIcon } from "./symbol";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";

const MARKS: Readonly<Record<"about" | "lock" | "hidden", SymbolIcon>> = {
  about: S.details,
  lock: S.lock,
  // Who else sees a value: a birthday only you see, a field only officers see (#7898).
  hidden: S.hide,
};

/**
 * A fact about a setting as a small symbol beside it, its words on hover,
 * focus or a tap (#7899 row 18; Paul, 12-14: "Maybe it's an icon, that you
 * hover over and you see something"), in place of a caption sentence under
 * the row. `about` is an i in a circle; `lock` is what a setting or a
 * value the viewer can't change says why with (a name the chapter set, a
 * role out of reach); `hidden` an eye struck through, saying who else sees
 * a value. The phone's is
 * `apps/mobile/frapp/ui/about-mark.tsx`.
 *
 * It is a button, as `StatusSymbol` is, so the words are reachable by
 * keyboard and touch, and a screen reader reads them as its name.
 */
export function AboutMark({
  word,
  mark = "about",
  beside = "value",
  className,
}: {
  word: string;
  mark?: keyof typeof MARKS;
  /** What it stands beside: a page's own name wants a larger one. */
  beside?: "value" | "title";
  className?: string;
}) {
  const Glyph = MARKS[mark];
  return (
    // The about mark's i opens help a person asked for, so its words may be
    // a sentence; every other mark names its fact (frapp-ui.md § HoverWord).
    <HoverWord word={word} verbatim={mark === "about"}>
      <button
        type="button"
        aria-label={word}
        data-mark={mark}
        className={cn(
          "fr:grid fr:size-status-button fr:shrink-0 fr:cursor-default fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0",
          beside === "title" ? "fr:text-text-muted" : "fr:text-text-faint",
          FOCUS_CLASS,
          REACH_CLASS,
          className,
        )}
      >
        <Glyph
          aria-hidden="true"
          className={beside === "title" ? "fr:size-icon" : "fr:size-icon-small"}
        />
      </button>
    </HoverWord>
  );
}

"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";

/**
 * A fact drawn as a symbol, its word on hover, focus or a tap (#7897; Paul,
 * 12-14: "Maybe it's an icon, that you hover over and you see something").
 * For what is so about a thing and can't be changed here: required, how it
 * repeats, its points. Quiet ink, no border, no chevron, so it never reads
 * as something to press and change. `label` is the few characters drawn
 * beside it when the symbol alone can't say it (the points' number).
 *
 * A button only so the word is reachable by keyboard and by touch, and so a
 * screen reader reads the word; it does nothing. The phone's twin is
 * `apps/mobile/frapp/ui/fact-symbol.tsx`.
 */
export function FactSymbol({
  icon,
  word,
  label,
  tone = "quiet",
  className,
}: {
  icon: ReactNode;
  word: string;
  label?: string;
  /** Gold is Frapp speaking (a suggestion it is building). */
  tone?: "quiet" | "gold";
  className?: string;
}) {
  return (
    <HoverWord word={word}>
      <button
        type="button"
        aria-label={word}
        className={cn(
          "fr:inline-flex fr:h-status-button fr:shrink-0 fr:cursor-default fr:items-center fr:gap-1 fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0 fr:text-label fr:[&_svg]:size-icon",
          tone === "gold" ? "fr:text-house-gold" : "fr:text-text-muted",
          label ? "fr:px-1" : "fr:w-status-button fr:justify-center",
          FOCUS_CLASS,
          REACH_CLASS,
          className,
        )}
      >
        <span aria-hidden="true" className="fr:contents">
          {icon}
        </span>
        {label ? <span aria-hidden="true">{label}</span> : null}
      </button>
    </HoverWord>
  );
}

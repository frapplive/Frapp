"use client";

import type { ReactNode } from "react";
import { cn } from "../ui/cn";
import { FOCUS_INSIDE_CLASS } from "../ui/focus";
import { pressAttributes } from "../ui/press-name";
import type { SymbolIcon } from "../ui/symbol";

/**
 * A row over the sidebar's channels: the press is its whole width. Each
 * caller gives its side padding, which differs inside a card.
 */
export const HOME_ROW_CLASS =
  "fr:flex fr:w-full fr:min-w-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:bg-transparent fr:text-left";
export const HOME_ROW_SYMBOL_CLASS =
  "fr:size-icon-small fr:shrink-0 fr:text-text-faint";

/** A ticket or a note over the channels: the paper is the button. */
export const PAPER_CLASS =
  "fr:block fr:w-full fr:cursor-pointer fr:rounded-control fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:transition-opacity fr:active:opacity-pressed fr:aria-disabled:cursor-default";

/** A quiet line that shows or hides rows: Show 3 more, 2 reminders set. */
export function QuietLine({
  track,
  icon: Icon,
  expanded,
  onClick,
  className,
  children,
}: {
  track: string;
  icon: SymbolIcon;
  expanded: boolean;
  onClick: () => void;
  /** Its side padding, and a flex share. */
  className: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      {...pressAttributes(track)}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        HOME_ROW_CLASS,
        "fr:h-nav-row-dense fr:shrink-0 fr:text-small fr:whitespace-nowrap fr:text-text-muted fr:hover:bg-fill-hover fr:hover:text-text",
        FOCUS_INSIDE_CLASS,
        className,
      )}
    >
      <Icon aria-hidden="true" className={HOME_ROW_SYMBOL_CLASS} />
      {children}
    </button>
  );
}

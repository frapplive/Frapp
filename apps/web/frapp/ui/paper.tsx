"use client";

import Link from "next/link";
import { Children, type ReactNode } from "react";
import type { PaperBox } from "@repo/hooks/paper-box";
import { cn } from "./cn";
import { FOCUS_CLASS, FOCUS_ON_PAPER_CLASS, REACH_CLASS } from "./focus";
import { ContextMenu, type MenuEntries } from "./menu";
import { pressAttributes } from "./press-name";

/** A thing cut from paper that is pressed: the paper is the button. */
export const PAPER_CLASS =
  "fr:flex fr:flex-col fr:w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-inherit fr:no-underline fr:transition-opacity fr:active:opacity-pressed fr:aria-disabled:cursor-default";

/** A press on a part of a sheet that isn't the whole of it: a face, a status, a chip. */
export const PAPER_PART_CLASS = cn(
  "fr:max-w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans fr:transition-opacity fr:active:opacity-pressed",
  FOCUS_ON_PAPER_CLASS,
  REACH_CLASS,
);

/** The ring round the one that is open beside the list. */
export const PAPER_CURRENT_CLASS =
  "fr:ring-2 fr:ring-text fr:ring-offset-2 fr:ring-offset-pane";

/** Where a second press lies over the paper: on its box, or its button. */
export const OVER_PAPER_CLASS =
  "fr:absolute fr:cursor-pointer fr:rounded-control fr:border-0 fr:bg-transparent fr:disabled:cursor-default";

/**
 * Something cut from paper under the pointer (a note, a line of a pad), the phone's `ui/paper.tsx` on web. It goes to `href`, or a press is
 * `onOpen`'s. What else there is to press on it is `over`: a button of its own
 * beside the paper's and not inside it, so a keyboard finds both.
 */
export function PressedPaper({
  track,
  label,
  menu,
  menuLabel = label,
  href,
  current = false,
  warm,
  onOpen,
  part = false,
  over,
  children,
}: {
  track: string;
  /** All it says, in one line. */
  label: string;
  /** Its right click. */
  menu?: MenuEntries;
  menuLabel?: string;
  href?: string;
  /** What it goes to is open beside it. */
  current?: boolean;
  /** `warmsAddress` of where `onOpen` goes. */
  warm?: { "data-warm": string };
  onOpen?: () => void;
  /** A line of a sheet, which draws its own `current`, not a sheet. */
  part?: boolean;
  over?: ReactNode;
  children: ReactNode;
}) {
  const press = {
    ...pressAttributes(track),
    "aria-label": label,
    className: cn(
      PAPER_CLASS,
      part
        ? FOCUS_ON_PAPER_CLASS
        : cn("fr:h-full fr:rounded-group", FOCUS_CLASS),
      current && !part && PAPER_CURRENT_CLASS,
    ),
  };
  const paper = (
    <div className="fr:relative fr:min-w-0 fr:flex-1">
      {href ? (
        <Link href={href} aria-current={current || undefined} {...press}>
          {children}
        </Link>
      ) : (
        <button
          type="button"
          aria-disabled={onOpen ? undefined : true}
          {...warm}
          onClick={onOpen}
          {...press}
        >
          {children}
        </button>
      )}
      {over}
    </div>
  );
  if (!menu || (typeof menu !== "function" && menu.length === 0)) return paper;
  return (
    <ContextMenu entries={menu} label={menuLabel}>
      {paper}
    </ContextMenu>
  );
}

/** The press over a box drawn on paper. `className` is how far it reaches. */
export function BoxPress({
  box,
  className,
}: {
  box: PaperBox;
  className: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={box.done}
      disabled={box.held}
      aria-label={box.label}
      {...pressAttributes(box.track)}
      onClick={box.onPress}
      className={cn(
        OVER_PAPER_CLASS,
        "fr:left-0",
        className,
        FOCUS_ON_PAPER_CLASS,
      )}
    />
  );
}

const TWOS_CLASS = "fr:grid fr:grid-cols-2 fr:gap-x-3 fr:gap-y-4";

/**
 * Paper laid out: one alone has the whole width, and more are in twos, or one
 * over another where it is `stacked`.
 */
export function PaperGrid({
  stacked = false,
  children,
}: {
  stacked?: boolean;
  children: readonly ReactNode[];
}) {
  const one = stacked || children.length === 1;
  return (
    <div role="list" className={one ? "fr:grid fr:gap-y-4" : TWOS_CLASS}>
      {Children.map(children, (child) => (
        <div role="listitem" className="fr:flex fr:min-w-0">
          {child}
        </div>
      ))}
    </div>
  );
}

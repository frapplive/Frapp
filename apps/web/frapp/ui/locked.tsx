"use client";

import { createContext, useContext, type ReactNode } from "react";
import { LOCKED_WORDS } from "@repo/validation";
import { cn } from "./cn";
import { useFieldControl } from "./field";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";
import { PLATE_FOCUS_CLASSES, PLATE_INK_CLASSES, useOnPlate } from "./on-plate";
import { S } from "./symbol";

/**
 * Facts and things you change look different (Paul, 2026-12-14).
 * What the viewer can't change is drawn as a
 * fact: its value in plain words with a small lock, and the lock's word on
 * hover or keyboard focus says why (the phone's opens on a tap). Never a greyed field, a greyed switch or a
 * "Your role can't…" sentence under the form.
 *
 * The phone's are `apps/mobile/frapp/ui/locked.tsx`.
 */

/**
 * Why nothing under here can be changed ("Read only" on a chat only
 * chapter's settings page, #8877), or `null`. Every control that can be
 * `locked` reads it, so a page that locks whole says so once.
 */
const LockedHereContext = createContext<string | null>(null);
export const LockedHere = LockedHereContext.Provider;

/** The page's lock, or else the control's own. */
export function useLock(
  locked?: string | boolean | null,
): string | boolean | null {
  const here = useContext(LockedHereContext);
  return here ?? locked ?? null;
}

/**
 * The lock alone, after a value or a row's title. A button, so the reason
 * is reachable by keyboard and touch and read out, like a status symbol.
 */
export function LockMark({
  why,
  className,
}: {
  /** Why it can't be changed: "Your rank or higher". */
  why?: string | null;
  className?: string;
}) {
  const word = why || LOCKED_WORDS.why;
  const plate = useOnPlate();
  return (
    <HoverWord word={word}>
      <button
        type="button"
        aria-label={word}
        data-locked=""
        className={cn(
          "fr:grid fr:size-status-button fr:shrink-0 fr:cursor-default fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0",
          plate ? PLATE_INK_CLASSES[plate] : "fr:text-text-faint",
          plate ? PLATE_FOCUS_CLASSES[plate] : FOCUS_CLASS,
          REACH_CLASS,
          className,
        )}
      >
        <S.lock aria-hidden="true" className="fr:size-icon-small" />
      </button>
    </HoverWord>
  );
}

/**
 * "View only" with the lock: on a section header (its `action`) or a page
 * header, for a part of a page the viewer can read but not change. Its word
 * on hover is the reason. Nothing on a page that locks whole, whose own row
 * already says it.
 */
export function ViewOnly({
  why,
  className,
}: {
  why?: string | null;
  className?: string;
}) {
  const word = why || LOCKED_WORDS.why;
  if (useContext(LockedHereContext)) return null;
  return (
    <HoverWord word={word}>
      <button
        type="button"
        aria-label={`${LOCKED_WORDS.viewOnly}. ${word}`}
        data-view-only=""
        className={cn(
          "fr:inline-flex fr:shrink-0 fr:cursor-default fr:items-center fr:gap-1 fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-meta fr:text-text-faint",
          FOCUS_CLASS,
          REACH_CLASS,
          className,
        )}
      >
        <S.lock aria-hidden="true" className="fr:size-icon-small" />
        {LOCKED_WORDS.viewOnly}
      </button>
    </HoverWord>
  );
}

/**
 * A value as a fact, with the lock after it: a row's trailing end, in place
 * of the control the viewer can't use.
 */
export function LockedValue({
  children,
  why,
  tone = "muted",
  className,
}: {
  /** The value in words: "On", "30 days", "Founders". */
  children: ReactNode;
  why?: string | null;
  /**
   * `muted` in a row's trailing place; `body` in a field's place, where it
   * reads as the field's value (the phone's `tone`).
   */
  tone?: "muted" | "body";
  className?: string;
}) {
  // Inside a `Field`, the label names the fact for a screen reader: the
  // label element can't point at a value that isn't a control.
  const field = useFieldControl();
  const plate = useOnPlate();
  return (
    <span
      role={field ? "group" : undefined}
      aria-labelledby={field ? field.labelId : undefined}
      data-locked-value=""
      className={cn(
        "fr:inline-flex fr:min-w-0 fr:items-center fr:gap-1",
        plate
          ? cn("fr:text-body", PLATE_INK_CLASSES[plate])
          : tone === "body"
            ? "fr:text-body fr:text-text"
            : "fr:text-label fr:text-text-muted",
        className,
      )}
    >
      <span className="fr:min-w-0 fr:truncate">{children}</span>
      <LockMark why={why} />
    </span>
  );
}

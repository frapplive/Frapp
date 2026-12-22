"use client";

import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { pressAttributes, wordsOf } from "./press-name";
import { S } from "./symbol";

/**
 * A section's title: small, muted, in sentence case, never bold capitals
 * (rulebook § 7). A count sits after it in the fainter grey, and one quiet
 * action may sit at the trailing edge ("Add people").
 *
 * Pass `folded` and `onFoldedChange` and the title is a button that folds
 * the section, with the chevron after the name.
 */
export function SectionHeader({
  title,
  count,
  countTone,
  action,
  folded,
  onFoldedChange,
  className,
}: {
  title: string;
  /** "4 people · 1 done", or a number. */
  count?: ReactNode;
  /** A count that asks for action, in the warning colour: "Suggested tasks 5". */
  countTone?: "warn";
  action?: ReactNode;
  folded?: boolean;
  onFoldedChange?: (folded: boolean) => void;
  className?: string;
}) {
  const Chevron = folded ? S.open : S.expand;
  return (
    <div
      className={cn(
        "fr:flex fr:min-h-control-small fr:items-center fr:gap-2 fr:text-label fr:text-text-muted",
        className,
      )}
    >
      {onFoldedChange ? (
        <h2 className="fr:m-0 fr:text-label fr:font-semibold">
          <button
            type="button"
            aria-expanded={!folded}
            onClick={() => onFoldedChange(!folded)}
            className={cn(
              "fr:flex fr:cursor-pointer fr:items-center fr:gap-1 fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:font-semibold fr:text-text-muted fr:hover:text-text",
              FOCUS_CLASS,
              REACH_CLASS,
            )}
          >
            {title}
            <Chevron aria-hidden="true" className="fr:size-icon-small" />
          </button>
        </h2>
      ) : (
        <h2 className="fr:m-0 fr:text-label fr:font-semibold">{title}</h2>
      )}
      {count !== undefined && count !== null ? (
        <span
          className={
            countTone === "warn" ? "fr:text-warn" : "fr:text-text-faint"
          }
        >
          {count}
        </span>
      ) : null}
      {action ? <div className="fr:ml-auto fr:flex">{action}</div> : null}
    </div>
  );
}

/**
 * The quiet worded action a section header or an empty line carries: a link
 * in the chapter's colour, which is what the colour is for.
 */
export function LinkButton({
  size = "label",
  track,
  className,
  ...props
}: ComponentPropsWithRef<"button"> & {
  /** The type role of the line it sits in. */
  size?: "label" | "meta";
  /** Its recorded name when its words are built at runtime (`press-name.ts`). */
  track?: string;
}) {
  return (
    <button
      {...pressAttributes(track ?? wordsOf(props.children))}
      type="button"
      className={cn(
        "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:font-semibold fr:text-accent-text fr:hover:underline fr:disabled:cursor-default fr:disabled:text-text-off fr:disabled:no-underline",
        size === "label" ? "fr:text-label" : "fr:text-meta",
        FOCUS_CLASS,
        REACH_CLASS,
        className,
      )}
      {...props}
    />
  );
}

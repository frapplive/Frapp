"use client";

import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";
import { pressAttributes, wordsOf } from "./press-name";
import { S } from "./symbol";
import { useGreyedReason } from "./use-greyed-reason";

/**
 * A section's title: small, muted, in sentence case, never bold capitals. A
 * count sits after it in the fainter grey, and one quiet action may sit at the
 * trailing edge ("Add people").
 *
 * Pass `folded` and `onFoldedChange` and the title is a button that folds
 * the section, with the chevron after the name.
 */
export function SectionHeader({
  title,
  count,
  countTone,
  size = "label",
  action,
  folded,
  onFoldedChange,
  className,
}: {
  title: string;
  /** `title` on a page made of parts, each with headings of its own under it. */
  size?: keyof typeof TITLE_CLASSES;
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
        <h2 className={cn("fr:m-0 fr:font-semibold", TITLE_CLASSES[size])}>
          {title}
        </h2>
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

const TITLE_CLASSES = {
  label: "fr:text-label",
  title: "fr:text-title fr:text-text",
} as const;

const LINK_TONE_CLASSES = {
  plain: "fr:text-accent-text fr:hover:underline",
  quiet: "fr:text-text-muted fr:hover:text-text",
} as const;
const LINK_OPENS_CLASS = "fr:inline-flex fr:items-center fr:gap-0.5";

/**
 * The quiet worded action a section header or an empty line carries: a link
 * in the chapter's colour, which is what the colour is for. `quiet` is the
 * grey one, for the lesser way beside a main button.
 *
 * `unmet` greys it and says why on hover, on focus and on a press, as a
 * `Button`'s does; pass `null` once it is met.
 */
export function LinkButton({
  size = "label",
  tone = "plain",
  opens = false,
  unmet,
  track,
  className,
  onClick,
  onPointerDown,
  children,
  ...props
}: ComponentPropsWithRef<"button"> & {
  /** The type role of the line it sits in. */
  size?: "label" | "meta";
  tone?: keyof typeof LINK_TONE_CLASSES;
  /** It goes to a page of its own: quiet, with a row's chevron. */
  opens?: boolean;
  /** Why it can't be pressed yet. */
  unmet?: string | null;
  /** Its recorded name when its words are built at runtime (`press-name.ts`). */
  track?: string;
}) {
  const reasonId = useId();
  const saying = useGreyedReason(unmet);
  const look = opens ? "quiet" : tone;
  return (
    <>
      <HoverWord
        word={unmet}
        open={saying.open}
        onOpenChange={saying.onOpenChange}
        steady={unmet !== undefined}
      >
        <button
          {...pressAttributes(
            track ?? wordsOf(children),
            unmet ? "greyed" : undefined,
          )}
          type="button"
          aria-disabled={unmet ? true : undefined}
          aria-describedby={unmet && !saying.open ? reasonId : undefined}
          className={cn(
            "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:font-semibold fr:disabled:cursor-default fr:disabled:text-text-off fr:disabled:no-underline fr:aria-disabled:cursor-default fr:aria-disabled:text-text-off fr:aria-disabled:no-underline",
            LINK_TONE_CLASSES[look],
            opens && LINK_OPENS_CLASS,
            size === "label" ? "fr:text-label" : "fr:text-meta",
            FOCUS_CLASS,
            REACH_CLASS,
            className,
          )}
          onPointerDown={(event) => {
            onPointerDown?.(event);
            saying.pressed();
          }}
          onClick={(event) => {
            if (unmet) {
              event.preventDefault();
              saying.say();
              return;
            }
            onClick?.(event);
          }}
          {...props}
        >
          {children}
          {opens ? (
            <S.open aria-hidden="true" className="fr:size-icon-small" />
          ) : null}
        </button>
      </HoverWord>
      {unmet ? (
        // Hidden, and still read as the description it is named by.
        <span id={reasonId} hidden>
          {unmet}
        </span>
      ) : null}
    </>
  );
}

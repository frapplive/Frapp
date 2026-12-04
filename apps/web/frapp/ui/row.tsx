"use client";

import Link from "next/link";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "./cn";

/**
 * A group: rows on one raised, edged surface, ruled apart by a line. A list
 * is rows in a group, never a card around every row (principle 16, P3.6).
 */
export function Group({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      role="list"
      className={cn(
        "fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The compact list row: a lead (a face, a symbol, a time), a title, one meta
 * line, and a trailing thing (a status symbol, a count, the one action done
 * most). A row only opens its thing; every other action lives on the thing's
 * own page (principle 1).
 *
 * Give it `onOpen` (or `href`) and the whole row is the target, while a
 * trailing control stays its own. `emphasis` is for a list that marks what
 * is new: unread is white and bold, read is grey (principle 16). The title
 * and the meta line each stay on one line and truncate: a long name never
 * breaks the row (P5.1).
 */
const ROW_SIZE_CLASSES = {
  base: "fr:min-h-row fr:py-2",
  compact: "fr:min-h-row-compact fr:py-1",
} as const;

const ROW_TITLE_CLASSES = {
  normal: "fr:font-semibold fr:text-text",
  unread: "fr:font-bold fr:text-text",
  read: "fr:font-regular fr:text-text-muted",
} as const;

export type RowSize = keyof typeof ROW_SIZE_CLASSES;
export type RowEmphasis = keyof typeof ROW_TITLE_CLASSES;

export function Row({
  lead,
  title,
  meta,
  trailing,
  size = "base",
  emphasis = "normal",
  onOpen,
  href,
  current = false,
  className,
}: {
  lead?: ReactNode;
  title: ReactNode;
  /** One line: the facts people decide by, in the same order on both apps. */
  meta?: ReactNode;
  trailing?: ReactNode;
  size?: RowSize;
  emphasis?: RowEmphasis;
  /** Opens the row's thing. The whole row takes the press. */
  onOpen?: () => void;
  /** Or the address it opens. */
  href?: string;
  /** This row's thing is the one open beside the list. */
  current?: boolean;
  className?: string;
}) {
  const opens = Boolean(onOpen ?? href);
  const titleClass = cn(
    "fr:block fr:truncate fr:text-left fr:text-body",
    ROW_TITLE_CLASSES[emphasis],
  );
  // The title is the control, stretched over the row by its `after`, so the
  // row has one name and a trailing button is never nested inside another.
  const targetClass = cn(
    titleClass,
    "fr:w-full fr:cursor-pointer fr:rounded-none fr:border-0 fr:bg-transparent fr:p-0 fr:outline-none fr:after:absolute fr:after:inset-0 fr:focus-visible:after:outline-3 fr:focus-visible:after:-outline-offset-3 fr:focus-visible:after:outline-focus",
  );
  return (
    <div
      role="listitem"
      aria-current={current ? "true" : undefined}
      className={cn(
        "fr:relative fr:flex fr:items-center fr:gap-3.5 fr:border-t fr:border-line fr:px-control-inset fr:transition-colors fr:first:border-t-0",
        ROW_SIZE_CLASSES[size],
        current
          ? "fr:bg-held"
          : opens && "fr:hover:bg-fill-hover fr:has-[:active]:bg-fill-active",
        className,
      )}
    >
      {lead ? <div className="fr:flex fr:shrink-0 fr:items-center">{lead}</div> : null}
      <div className="fr:min-w-0 fr:flex-1">
        {href ? (
          // A client navigation, as the sidebar's rows are: the window, the
          // cache and a showing toast all stay.
          <Link href={href} className={targetClass}>
            {title}
          </Link>
        ) : onOpen ? (
          <button type="button" onClick={onOpen} className={targetClass}>
            {title}
          </button>
        ) : (
          <div className={titleClass}>{title}</div>
        )}
        {meta ? (
          <div className="fr:truncate fr:text-meta fr:text-text-muted">{meta}</div>
        ) : null}
      </div>
      {trailing ? (
        <div className="fr:relative fr:flex fr:shrink-0 fr:items-center fr:gap-2">
          {trailing}
        </div>
      ) : null}
    </div>
  );
}

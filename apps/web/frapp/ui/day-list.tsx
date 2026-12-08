"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { EVENT_COLOR_CLASSES, type EventColor } from "./chip";
import { Group } from "./row";

/**
 * A list of days (R2Schedule, R15Required): each day's name and date in a
 * column before its rows, the rows in one group. Calendar's Schedule is the
 * first; any list that files things by day (a member's Hours, Points) can
 * take it.
 *
 * At the narrowest pane (576) the column still leaves the rows 400.
 */
export function DayList({
  label,
  className,
  children,
}: {
  /** What the days are, for a screen reader: "Schedule". */
  label: string;
  className?: string;
  /** `DaySection`s. */
  children: ReactNode;
}) {
  return (
    <div
      aria-label={label}
      className={cn("fr:flex fr:flex-col fr:gap-5", className)}
    >
      {children}
    </div>
  );
}

export function DaySection({
  id,
  heading,
  date,
  current = false,
  above,
  children,
}: {
  /** The section's anchor, so an address can land on the day. */
  id?: string;
  /** "Today", "Saturday". */
  heading: string;
  /** "Thursday, December 3", "December 5", or nothing. */
  date?: string;
  /** Today: its name in the chapter's colour (R2Schedule). */
  current?: boolean;
  /** A quiet line above the rows: a birthday (R2Schedule). */
  above?: ReactNode;
  /** The day's rows, or an `EmptyLine`. */
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-label={date ? `${heading}, ${date}` : heading}
      className="fr:scroll-mt-4"
    >
      <div className="fr:flex">
        <div className="fr:w-day-column fr:shrink-0 fr:pt-3">
          <p
            className={cn(
              "fr:m-0 fr:text-label fr:font-semibold",
              current ? "fr:text-accent-text" : "fr:text-text",
            )}
          >
            {heading}
          </p>
          {date ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">{date}</p>
          ) : null}
        </div>
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-2">
          {above}
          {children}
        </div>
      </div>
    </section>
  );
}

/** A day's rows on one surface. */
export function DayGroup({ children }: { children: ReactNode }) {
  return <Group>{children}</Group>;
}

/**
 * One row of a day: the time in a column, the thing's name over one meta
 * line, and a trailing thing (a Required chip, how it went). An event wears
 * its type's colour as a rail down the row's edge; a task leads with its
 * circle instead (`lead`).
 *
 * The whole row opens its thing, as `Row` does, and a trailing control
 * stays its own.
 */
export function TimeRow({
  time,
  color,
  lead,
  title,
  meta,
  trailing,
  href,
  onOpen,
  label,
}: {
  /** "7:00 PM", "All day". Left out for a task, which leads with `lead`. */
  time?: string;
  /** The event type's colour; `null` draws the rail in the line's grey. */
  color?: EventColor | null;
  lead?: ReactNode;
  title: string;
  meta?: string;
  trailing?: ReactNode;
  href?: string;
  onOpen?: () => void;
  /** What a screen reader hears for the row's name, when the title isn't it. */
  label?: string;
}) {
  const targetClass =
    "fr:block fr:w-full fr:cursor-pointer fr:truncate fr:rounded-none fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-body fr:font-semibold fr:text-text fr:outline-none fr:after:absolute fr:after:inset-0 fr:focus-visible:after:outline-3 fr:focus-visible:after:-outline-offset-3 fr:focus-visible:after:outline-focus";
  const opens = Boolean(href ?? onOpen);
  return (
    <div
      role="listitem"
      className={cn(
        "fr:relative fr:flex fr:min-h-row fr:items-center fr:gap-3.5 fr:border-t fr:border-line fr:px-control-inset fr:py-2 fr:transition-colors fr:first:border-t-0",
        opens && "fr:hover:bg-fill-hover fr:has-[:active]:bg-fill-active",
      )}
    >
      {time !== undefined ? (
        <>
          <i
            aria-hidden="true"
            className={cn(
              "fr:absolute fr:top-2 fr:bottom-2 fr:left-0 fr:block fr:w-rail fr:rounded-full",
              color ? EVENT_COLOR_CLASSES[color] : "fr:bg-line-strong",
            )}
          />
          <span className="fr:w-time-column fr:shrink-0 fr:text-label fr:font-semibold fr:text-text fr:tabular-nums">
            {time}
          </span>
        </>
      ) : null}
      {lead ? (
        <div className="fr:relative fr:flex fr:shrink-0 fr:items-center">
          {lead}
        </div>
      ) : null}
      <div className="fr:min-w-0 fr:flex-1">
        {href ? (
          <Link href={href} className={targetClass} aria-label={label}>
            {title}
          </Link>
        ) : onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className={targetClass}
            aria-label={label}
          >
            {title}
          </button>
        ) : (
          <div className="fr:truncate fr:text-body fr:font-semibold fr:text-text">
            {title}
          </div>
        )}
        {meta ? (
          <div className="fr:truncate fr:text-meta fr:text-text-muted">
            {meta}
          </div>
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

/** A task's circle: empty while it is open (R2Schedule). */
export function TaskCircle({ overdue = false }: { overdue?: boolean }) {
  return (
    <i
      aria-hidden="true"
      className={cn(
        "fr:block fr:size-icon fr:rounded-full fr:border-2",
        overdue ? "fr:border-bad" : "fr:border-control-mark",
      )}
    />
  );
}

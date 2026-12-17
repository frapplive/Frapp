"use client";

import Link from "next/link";
import { cn } from "./cn";
import { EVENT_COLOR_CLASSES, type EventColor } from "./chip";
import { FOCUS_CLASS } from "./focus";
import { ContextMenu, type MenuEntries } from "./menu";

/**
 * A month of days in seven columns (R2Month): each day its number, a chip
 * per event in its type's colour, and one quiet line under them for what
 * didn't fit and the tasks due. Today's number sits on the chapter's
 * colour. Days from the weeks either side are drawn faint.
 *
 * A chip opens its event, and its right click is the event's own menu, the
 * rows Schedule's right click shows (#7925); the day's number opens the day.
 */
export type MonthGridChip = {
  key: string;
  title: string;
  color: EventColor | null;
  href?: string;
  /** Open beside Calendar (#8138): held, as a list's open row is. */
  current?: boolean;
  /** The event's own menu on right click, and what the menu is called. */
  menu?: { entries: MenuEntries; label: string };
};

export type MonthGridCell = {
  /** `YYYY-MM-DD`. */
  day: string;
  /** "14". */
  number: string;
  inMonth: boolean;
  today: boolean;
  chips: readonly MonthGridChip[];
  /** "+2 · 4 tasks due". */
  foot?: string;
  /** What the day says aloud: "Thursday, December 3: Chapter, 3 tasks due". */
  label: string;
  /** Where the day's number goes: the day in Schedule. */
  href?: string;
};

export function MonthGrid({
  weekdays,
  weeks,
  label,
  onDay,
}: {
  /** "Sunday" … "Saturday", in the grid's order. */
  weekdays: readonly string[];
  weeks: readonly (readonly MonthGridCell[])[];
  /** "December". */
  label: string;
  /** A day's number was pressed, beside its address. */
  onDay?: (day: string) => void;
}) {
  return (
    <div
      role="grid"
      aria-label={label}
      className="fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised"
    >
      <div
        role="row"
        className="fr:grid fr:grid-cols-7 fr:border-b fr:border-line"
      >
        {weekdays.map((weekday) => (
          <div
            key={weekday}
            role="columnheader"
            className="fr:truncate fr:py-2 fr:text-center fr:text-meta fr:text-text-muted"
          >
            {weekday}
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div
          key={week[0]?.day}
          role="row"
          className="fr:grid fr:grid-cols-7 fr:border-t fr:border-line fr:first-of-type:border-t-0"
        >
          {week.map((cell) => (
            <Cell key={cell.day} cell={cell} onDay={onDay} />
          ))}
        </div>
      ))}
    </div>
  );
}

function Cell({
  cell,
  onDay,
}: {
  cell: MonthGridCell;
  onDay?: (day: string) => void;
}) {
  const number = (
    <span
      className={cn(
        "fr:grid fr:size-icon-large fr:place-items-center fr:rounded-full fr:text-label fr:font-semibold fr:tabular-nums",
        cell.today
          ? "fr:bg-accent-primary fr:text-accent-on-primary"
          : cell.inMonth
            ? "fr:text-text"
            : "fr:text-text-off",
      )}
    >
      {cell.number}
    </span>
  );
  return (
    <div
      role="gridcell"
      aria-current={cell.today ? "date" : undefined}
      className="fr:flex fr:min-h-month-cell fr:min-w-0 fr:flex-col fr:gap-1 fr:border-l fr:border-line fr:p-1.5 fr:first:border-l-0"
    >
      {cell.href ? (
        <Link
          href={cell.href}
          onClick={() => onDay?.(cell.day)}
          aria-label={cell.label}
          className={cn("fr:self-start fr:rounded-full", FOCUS_CLASS)}
        >
          {number}
        </Link>
      ) : (
        <span aria-label={cell.label} className="fr:self-start">
          {number}
        </span>
      )}
      {cell.chips.map((chip) => {
        const body = (
          <>
            <i
              aria-hidden="true"
              className={cn(
                "fr:absolute fr:top-1 fr:bottom-1 fr:left-0 fr:block fr:w-rail fr:rounded-full",
                chip.color
                  ? EVENT_COLOR_CLASSES[chip.color]
                  : "fr:bg-line-strong",
              )}
            />
            <span className="fr:line-clamp-2 fr:break-words">{chip.title}</span>
          </>
        );
        const chipClass = cn(
          "fr:relative fr:block fr:rounded-chip fr:py-1 fr:pr-1.5 fr:pl-2.5 fr:text-meta fr:font-semibold fr:text-text",
          chip.current ? "fr:bg-fill-active" : "fr:bg-fill-hover",
          !cell.inMonth && "fr:opacity-disabled",
        );
        if (chip.href) {
          const link = (
            <Link
              key={chip.key}
              href={chip.href}
              tabIndex={-1}
              aria-current={chip.current ? "true" : undefined}
              className={cn(chipClass, "fr:hover:bg-fill-active")}
            >
              {body}
            </Link>
          );
          return chip.menu ? (
            <ContextMenu
              key={chip.key}
              entries={chip.menu.entries}
              label={chip.menu.label}
            >
              {link}
            </ContextMenu>
          ) : (
            link
          );
        }
        return (
          <span key={chip.key} className={chipClass}>
            {body}
          </span>
        );
      })}
      {cell.foot ? (
        <span className="fr:truncate fr:text-meta fr:text-text-muted">
          {cell.foot}
        </span>
      ) : null}
    </div>
  );
}

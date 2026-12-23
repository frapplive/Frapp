"use client";

import Link from "next/link";
import { cn } from "./cn";
import { EVENT_COLOR_CLASSES, type EventColor } from "./chip";
import { ContextMenu, type MenuEntries } from "./menu";
import { SkeletonLine } from "./states";
import { S } from "./symbol";

/**
 * A month of days in seven columns (R2Month): each day its number, a chip
 * per event in its type's colour, and quiet controls under them that unfold
 * what didn't fit and the tasks due. Today's number sits on the chapter's
 * colour. Days from the weeks either side are drawn faint.
 *
 * A press anywhere on a day opens that day beside the month and holds it; a
 * chip opens its event or task, and an event chip's right click is the
 * event's own menu, the rows Schedule's right click shows (#7925).
 */
export type MonthGridChip = {
  key: string;
  title: string;
  color: EventColor | null;
  href?: string;
  /** Task chips lead with a small task circle instead of a colour rail. */
  kind?: "event" | "birthday" | "task";
  /** Task circle emphasis: overdue, due today, or ahead. */
  due?: "late" | "today" | "ahead";
  /** Open beside Calendar (#8138): held, as a list's open row is. */
  current?: boolean;
  /** The event's own menu on right click, and what the menu is called. */
  menu?: { entries: MenuEntries; label: string };
};

export type MonthGridCount = {
  /** "+2" or "3 tasks due". */
  label: string;
  chips: readonly MonthGridChip[];
  expanded: boolean;
  onToggle: () => void;
};

export type MonthGridCell = {
  /** `YYYY-MM-DD`. */
  day: string;
  /** "14". */
  number: string;
  inMonth: boolean;
  today: boolean;
  /** Open beside Month: held grey, as a list's open row is. */
  current?: boolean;
  chips: readonly MonthGridChip[];
  /** Hidden events and birthdays unfolded in place by "+N". */
  hiddenEvents?: MonthGridCount;
  /** Tasks due that day unfolded in place by "N tasks due". */
  tasks?: MonthGridCount;
  /** What the day says aloud: "Thursday, December 3: Chapter, 3 tasks due". */
  label: string;
  /** Where pressing the day goes: the day pane beside Month. */
  href?: string;
};

export function MonthGrid({
  weekdays,
  weeks,
  label,
  waiting = false,
}: {
  /** "Sunday" … "Saturday", in the grid's order. */
  weekdays: readonly string[];
  weeks: readonly (readonly MonthGridCell[])[];
  /** "December". */
  label: string;
  /** What is on each day isn't read yet: some days hold a bar, so the month doesn't read as empty. */
  waiting?: boolean;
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
            <Cell
              key={cell.day}
              cell={cell}
              waiting={waiting && cell.inMonth && Number(cell.number) % 3 === 1}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function renderChip(chip: MonthGridChip, inMonth: boolean) {
  const isTask = chip.kind === "task";
  const body = isTask ? (
    <>
      <i
        aria-hidden="true"
        className={cn(
          "fr:block fr:size-dot fr:shrink-0 fr:rounded-full fr:border-2",
          chip.due === "late"
            ? "fr:border-bad"
            : chip.due === "today"
              ? "fr:border-text"
              : "fr:border-control-mark",
        )}
      />
      <span className="fr:line-clamp-2 fr:break-words">{chip.title}</span>
    </>
  ) : (
    <>
      <i
        aria-hidden="true"
        className={cn(
          "fr:absolute fr:top-1 fr:bottom-1 fr:left-0 fr:block fr:w-rail fr:rounded-full",
          chip.color ? EVENT_COLOR_CLASSES[chip.color] : "fr:bg-line-strong",
        )}
      />
      <span className="fr:line-clamp-2 fr:break-words">{chip.title}</span>
    </>
  );
  const chipClass = cn(
    "fr:relative fr:rounded-chip fr:py-1 fr:pr-1.5 fr:text-meta fr:font-semibold fr:text-text",
    isTask
      ? "fr:flex fr:items-center fr:gap-1.5 fr:pl-1.5"
      : "fr:block fr:pl-2.5",
    chip.current ? "fr:bg-fill-active" : "fr:bg-fill-hover",
    !inMonth && "fr:opacity-disabled",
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
    <span key={chip.key} className={cn(chipClass, "fr:pointer-events-none")}>
      {body}
    </span>
  );
}

/** Shared styling for the quiet "+N" and "N tasks due" footer controls. */
const COUNT_BUTTON_CLASS =
  "fr:inline-flex fr:cursor-pointer fr:items-center fr:gap-0.5 fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-meta fr:text-text-muted fr:transition-colors fr:hover:text-text";

function Cell({
  cell,
  waiting,
}: {
  cell: MonthGridCell;
  /** Hold a bar where its first chip may be. */
  waiting: boolean;
}) {
  const number = (
    <span
      className={cn(
        "fr:relative fr:grid fr:size-icon-large fr:place-items-center fr:rounded-full fr:text-label fr:font-semibold fr:tabular-nums",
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
      aria-selected={cell.current ? "true" : undefined}
      className={cn(
        "fr:relative fr:flex fr:min-h-month-cell fr:min-w-0 fr:flex-col fr:gap-1 fr:border-l fr:border-line fr:p-1.5 fr:first:border-l-0",
        cell.current && "fr:bg-held",
      )}
    >
      {cell.href ? (
        <Link
          href={cell.href}
          aria-label={cell.label}
          className={cn(
            "fr:self-start fr:rounded-full fr:outline-none fr:after:absolute fr:after:inset-0 fr:focus-visible:after:outline-3 fr:focus-visible:after:-outline-offset-3 fr:focus-visible:after:rounded-tile fr:focus-visible:after:outline-focus",
            !cell.current &&
              "fr:after:transition-colors fr:hover:after:bg-fill-hover fr:active:after:bg-fill-active",
          )}
        >
          {number}
        </Link>
      ) : (
        <span aria-label={cell.label} className="fr:self-start">
          {number}
        </span>
      )}
      {waiting ? <SkeletonLine className="fr:mt-1" /> : null}
      {cell.chips.map((chip) => renderChip(chip, cell.inMonth))}
      {cell.hiddenEvents?.expanded
        ? cell.hiddenEvents.chips.map((chip) => renderChip(chip, cell.inMonth))
        : null}
      {cell.hiddenEvents || cell.tasks ? (
        <div className="fr:relative fr:flex fr:flex-wrap fr:items-center fr:gap-x-2 fr:gap-y-0.5">
          {cell.hiddenEvents ? (
            <button
              type="button"
              tabIndex={-1}
              aria-expanded={cell.hiddenEvents.expanded}
              onClick={cell.hiddenEvents.onToggle}
              className={cn(
                COUNT_BUTTON_CLASS,
                "fr:pointer-coarse:min-h-touch",
              )}
            >
              <span>{cell.hiddenEvents.label}</span>
              {cell.hiddenEvents.expanded ? (
                <S.collapse aria-hidden="true" className="fr:size-icon-small" />
              ) : (
                <S.expand aria-hidden="true" className="fr:size-icon-small" />
              )}
            </button>
          ) : null}
          {cell.tasks ? (
            <button
              type="button"
              tabIndex={-1}
              aria-expanded={cell.tasks.expanded}
              onClick={cell.tasks.onToggle}
              className={cn(
                COUNT_BUTTON_CLASS,
                "fr:pointer-coarse:min-h-touch",
              )}
            >
              <span>{cell.tasks.label}</span>
              {cell.tasks.expanded ? (
                <S.collapse aria-hidden="true" className="fr:size-icon-small" />
              ) : (
                <S.expand aria-hidden="true" className="fr:size-icon-small" />
              )}
            </button>
          ) : null}
        </div>
      ) : null}
      {cell.tasks?.expanded
        ? cell.tasks.chips.map((chip) => renderChip(chip, cell.inMonth))
        : null}
    </div>
  );
}

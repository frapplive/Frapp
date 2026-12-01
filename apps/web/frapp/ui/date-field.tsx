"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  formatWeekdayDay,
  localIsoDate,
  monthGrid,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import { CONTROL_WORDS } from "@repo/validation";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { IconButton } from "./icon-button";
import { PickerPill, type PickerSize } from "./picker";
import { Popover } from "./popover";

/**
 * A date is picked, never typed and never a native input (P7.6, rulebook
 * § 4). The pill reads the day written out ("Saturday, December 12", with
 * the year only when it is not this one) and opens a month.
 *
 * The month is a grid a keyboard can walk: the arrows move by a day and by a
 * week, Home and End go to the week's ends, Page Up and Page Down change the
 * month (with Shift, the year), Enter or Space picks. Today wears the
 * chapter's colour, as the Calendar's month does; the picked day sits on the
 * held grey. Picking is the commit: the month closes and focus goes back to
 * the pill.
 *
 * A day is an ISO day (`YYYY-MM-DD`) in the person's own time zone, and all
 * the arithmetic is on calendar days, so no day is lost to an offset or to a
 * clock change.
 */

/** `YYYY-MM-DD` to a local date at noon, or `null`. */
function fromIso(day: string | null | undefined): Date | null {
  return day ? parseBareDateLocalNoon(day) : null;
}

/** The day `days` calendar days after `day`. */
export function addDays(day: string, days: number): string {
  const at = fromIso(day);
  if (!at) return day;
  return localIsoDate(
    new Date(at.getFullYear(), at.getMonth(), at.getDate() + days),
  );
}

/**
 * The same day of the month `months` later, or that month's last day where
 * it has no such day (January 31 to February 28).
 */
export function addMonths(day: string, months: number): string {
  const at = fromIso(day);
  if (!at) return day;
  const first = new Date(at.getFullYear(), at.getMonth() + months, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return localIsoDate(
    new Date(first.getFullYear(), first.getMonth(), Math.min(at.getDate(), last)),
  );
}

/** A day held inside `min` and `max`, both ISO days and both optional. */
function clampDay(day: string, min?: string, max?: string): string {
  if (min && day < min) return min;
  if (max && day > max) return max;
  return day;
}

const WEEKDAYS = Array.from({ length: 7 }, (_, index) => {
  // 2023-01-01 was a Sunday.
  const at = new Date(2023, 0, 1 + index);
  const name = at.toLocaleDateString(undefined, { weekday: "long" });
  return { name, letter: Array.from(name)[0] ?? "" };
});

const DAY_CLASS =
  "fr:grid fr:size-control fr:cursor-pointer fr:place-items-center fr:rounded-full fr:border-0 fr:p-0 fr:font-sans fr:text-meta fr:font-semibold fr:tabular-nums fr:transition-colors fr:aria-disabled:cursor-default";

export function DateField({
  value,
  onChange,
  label,
  placeholder,
  min,
  max,
  size = "base",
  disabled = false,
  now,
  className,
}: {
  /** The picked day, `YYYY-MM-DD`, or `null`. */
  value: string | null;
  onChange: (day: string) => void;
  /** What the date is, for a screen reader: "Due". */
  label?: string;
  /** What the dashed pill says while no day is picked: "Add a date". */
  placeholder?: string;
  /** The first and last day that can be picked. */
  min?: string;
  max?: string;
  size?: PickerSize;
  disabled?: boolean;
  /** Today, for a test or a gallery that must not move. */
  now?: Date;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const today = now ?? new Date();
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      width="content"
      label={label}
      padded={false}
      className="fr:grid fr:gap-2 fr:p-3"
      trigger={
        <PickerPill
          shown={value ? formatWeekdayDay(value, today) : null}
          placeholder={placeholder}
          label={label}
          size={size}
          disabled={disabled}
          aria-haspopup="dialog"
          className={className}
        />
      }
    >
      <Month
        value={value}
        today={localIsoDate(today)}
        min={min}
        max={max}
        onPick={(day) => {
          setOpen(false);
          if (day !== value) onChange(day);
        }}
      />
    </Popover>
  );
}

/** The month a `DateField` opens: its header and its grid of days. */
function Month({
  value,
  today,
  min,
  max,
  onPick,
}: {
  value: string | null;
  today: string;
  min?: string;
  max?: string;
  onPick: (day: string) => void;
}) {
  // The day the keyboard is on. The month shown is always this day's month.
  const [cursor, setCursor] = useState(() =>
    clampDay(value ?? today, min, max),
  );
  const grid = useRef<HTMLDivElement>(null);
  // Focus follows the cursor once the grid has it: on opening, and after
  // each move. It runs before the popover looks for something to focus.
  const follow = useRef(true);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    grid.current
      ?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)
      ?.focus();
  }, [cursor]);

  const move = (day: string, focus: boolean) => {
    follow.current = focus;
    setCursor(clampDay(day, min, max));
  };
  const anchor = fromIso(cursor) ?? new Date();
  const month = anchor.getMonth();
  const days = monthGrid(anchor).map(localIsoDate);
  const weeks = Array.from({ length: 6 }, (_, week) =>
    days.slice(week * 7, week * 7 + 7),
  );
  const allowed = (day: string) => !(min && day < min) && !(max && day > max);
  const year = anchor.getFullYear();
  // A month with no day that can be picked can't be paged to.
  const noEarlier =
    min !== undefined && localIsoDate(new Date(year, month, 0)) < min;
  const noLater =
    max !== undefined && localIsoDate(new Date(year, month + 1, 1)) > max;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const weekday = anchor.getDay();
    const next: Record<string, string> = {
      ArrowLeft: addDays(cursor, -1),
      ArrowRight: addDays(cursor, 1),
      ArrowUp: addDays(cursor, -7),
      ArrowDown: addDays(cursor, 7),
      Home: addDays(cursor, -weekday),
      End: addDays(cursor, 6 - weekday),
      PageUp: addMonths(cursor, event.shiftKey ? -12 : -1),
      PageDown: addMonths(cursor, event.shiftKey ? 12 : 1),
    };
    const day = next[event.key];
    if (!day) return;
    event.preventDefault();
    move(day, true);
  };

  return (
    <>
      <div className="fr:flex fr:items-center fr:gap-1 fr:pl-2">
        <div
          aria-live="polite"
          className="fr:flex-1 fr:text-label fr:font-semibold fr:text-text"
        >
          {anchor.toLocaleDateString(undefined, {
            month: "long",
            year: "numeric",
          })}
        </div>
        <IconButton
          label={CONTROL_WORDS.previousMonth}
          size="small"
          disabled={noEarlier}
          onClick={() => move(addMonths(cursor, -1), false)}
        >
          <ChevronLeft aria-hidden="true" />
        </IconButton>
        <IconButton
          label={CONTROL_WORDS.nextMonth}
          size="small"
          disabled={noLater}
          onClick={() => move(addMonths(cursor, 1), false)}
        >
          <ChevronRight aria-hidden="true" />
        </IconButton>
      </div>
      <div ref={grid} role="grid" onKeyDown={onKeyDown}>
        <div role="row" className="fr:flex">
          {WEEKDAYS.map((weekday) => (
            <div
              key={weekday.name}
              role="columnheader"
              aria-label={weekday.name}
              className="fr:grid fr:h-8 fr:w-control fr:place-items-center fr:text-small fr:font-semibold fr:text-text-faint"
            >
              <span aria-hidden="true">{weekday.letter}</span>
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} role="row" className="fr:flex">
            {week.map((day) => {
              const at = fromIso(day)!;
              const picked = day === value;
              const isToday = day === today;
              const can = allowed(day);
              const quiet = !can || at.getMonth() !== month;
              const pickedToday = isToday && picked;
              const plain = can && !isToday && !picked;
              return (
                <button
                  key={day}
                  type="button"
                  role="gridcell"
                  data-day={day}
                  tabIndex={day === cursor ? 0 : -1}
                  aria-selected={picked}
                  aria-current={isToday ? "date" : undefined}
                  aria-disabled={can ? undefined : true}
                  aria-label={formatWeekdayDay(day, fromIso(today) ?? at) ?? day}
                  onClick={() => {
                    if (can) onPick(day);
                  }}
                  className={cn(
                    DAY_CLASS,
                    isToday
                      ? "fr:bg-accent-primary fr:text-accent-on-primary"
                      : picked
                        ? "fr:bg-held fr:text-text"
                        : quiet
                          ? "fr:bg-transparent fr:text-text-off"
                          : "fr:bg-transparent fr:text-text",
                    pickedToday && "fr:ring-2 fr:ring-text",
                    plain && "fr:hover:bg-fill-hover",
                    FOCUS_CLASS,
                  )}
                >
                  {at.getDate()}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}

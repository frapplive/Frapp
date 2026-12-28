"use client";

import {
  addIsoMonths,
  clampIsoDay,
  formatWeekdayDay,
  parseBareDateLocalNoon,
  weekdayColumns,
} from "@repo/formatting";
import { CONTROL_WORDS } from "@repo/validation";
import { useEffect, useRef, useState } from "react";
import { FOCUS_CLASS } from "../focus/focus.web";
import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import type { MonthLook } from "./month.look";
import { dayAfterKey, type DayRange, monthOf } from "./month.model";

const uiClass = webLook<MonthLook>("month");

const WEEKDAYS = weekdayColumns();

const DAY_CLASS = `fr:cursor-pointer fr:font-sans fr:tabular-nums fr:transition-colors fr:aria-disabled:cursor-default ${FOCUS_CLASS}`;
/** Today and picked: the day's own color, and an edge that says it is picked. */
const PICKED_TODAY_CLASS = `${DAY_CLASS} fr:ring-2 fr:ring-text`;

/**
 * The month a day is picked from. A keyboard can walk it (`dayAfterKey`), Enter
 * or Space picks, and picking is the commit.
 */
export function Month({
  value,
  today,
  min,
  max,
  onPick,
}: DayRange & {
  value: string | null;
  /** `YYYY-MM-DD` */
  today: string;
  onPick: (day: string) => void;
}) {
  // The day the keyboard is on. The month shown is always this day's month.
  const [cursor, setCursor] = useState(() =>
    clampIsoDay(value ?? today, min, max),
  );
  const grid = useRef<HTMLDivElement>(null);
  // Focus follows the cursor once the grid has it: on opening, and after
  // each move. It runs before the popover looks for something to focus.
  const follow = useRef(true);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [cursor]);

  const move = (day: string, focus: boolean) => {
    follow.current = focus;
    setCursor(clampIsoDay(day, min, max));
  };
  const { name, weeks, noEarlier, noLater } = monthOf(cursor, {
    value,
    today,
    min,
    max,
  });
  const now = parseBareDateLocalNoon(today) ?? undefined;

  return (
    <>
      <div className={uiClass("head")}>
        <div aria-live="polite" className={uiClass("name")}>
          {name}
        </div>
        <IconButton
          symbol="back"
          label={CONTROL_WORDS.previousMonth}
          size="small"
          // Greyed, not disabled: at the limit it keeps the focus it has.
          aria-disabled={noEarlier || undefined}
          onClick={() => {
            if (!noEarlier) move(addIsoMonths(cursor, -1), false);
          }}
        />
        <IconButton
          symbol="open"
          label={CONTROL_WORDS.nextMonth}
          size="small"
          aria-disabled={noLater || undefined}
          onClick={() => {
            if (!noLater) move(addIsoMonths(cursor, 1), false);
          }}
        />
      </div>
      <div
        ref={grid}
        role="grid"
        onKeyDown={(event) => {
          const day = dayAfterKey(cursor, event);
          if (!day) return;
          event.preventDefault();
          move(day, true);
        }}
      >
        <div role="row" className={uiClass("week")}>
          {WEEKDAYS.map((weekday) => (
            <div
              key={weekday.name}
              role="columnheader"
              aria-label={weekday.name}
              className={uiClass("weekday")}
            >
              <span aria-hidden="true" className={uiClass("letter")}>
                {weekday.letter}
              </span>
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]!.day} role="row" className={uiClass("week")}>
            {week.map(({ day, number, is, picked, isToday, can }) => {
              const dayClass =
                picked && isToday ? PICKED_TODAY_CLASS : DAY_CLASS;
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
                  aria-label={formatWeekdayDay(day, now) ?? day}
                  onClick={() => {
                    if (can) onPick(day);
                  }}
                  className={uiClass(
                    "day",
                    {
                      is,
                      hover:
                        is === undefined || is === "outside"
                          ? "plain"
                          : undefined,
                    },
                    dayClass,
                  )}
                >
                  <span className={uiClass("number")}>{number}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}

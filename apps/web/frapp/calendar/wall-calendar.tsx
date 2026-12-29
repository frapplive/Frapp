"use client";

import { type KeyboardEvent, useRef } from "react";
import { weekdayColumns } from "@repo/formatting";
import {
  CALENDAR_WORDS,
  useWallCalendar,
  type CalendarDrawn,
  type WallPage,
} from "@repo/hooks";
import { Wall, WallDay, WallWeek } from "@repo/ui/web/wall";
import { cn } from "../ui/cn";
import {
  FOCUS_CLASS,
  FOCUS_INSIDE_CLASS,
  REACH_CLASS,
} from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";

const WEEKDAY_LETTERS = weekdayColumns().map(({ letter }) => letter);

/** How far each arrow key goes, in days. */
const STEPS: Partial<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/** A press on the month's band, in the band's ink. */
const BAND_CLASS = cn(
  "fr:shrink-0 fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-paper-ink-light fr:transition-opacity fr:active:opacity-pressed",
  FOCUS_CLASS,
  REACH_CLASS,
);

/**
 * The calendar on the wall (#9143), the phone's `calendar/wall-calendar.tsx`
 * on web: the whole month where the days have room beside it, and over them a
 * week of it, or the month once its pull is pressed. The days are one Tab
 * stop, which the arrows move about in.
 */
export function WallCalendar({
  data,
  now,
  wall,
  day,
  beside,
}: {
  data: CalendarDrawn;
  now: Date;
  wall: WallPage;
  /** The day picked, or today. */
  day: string;
  /** It stands beside the days, not over them. */
  beside: boolean;
}) {
  const { title, weeks } = useWallCalendar(data, now, { page: wall.page, day });
  const month = beside || wall.open;
  const drawn = month ? weeks : weeks.filter(({ shown }) => shown);
  const cells = drawn.flatMap(({ days }) => days);
  const stop =
    cells.find((cell) => cell.picked) ??
    cells.find((cell) => cell.today) ??
    cells.find((cell) => !cell.outside) ??
    cells[0];
  const box = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
    const days = [
      ...(box.current?.querySelectorAll<HTMLElement>("[data-day]") ?? []),
    ];
    const at = days.findIndex((each) => each === document.activeElement);
    if (at === -1) return;
    event.preventDefault();
    days[at + step]?.focus();
  };

  return (
    <Wall
      month={title}
      size={beside ? "small" : undefined}
      aside={
        <div className="fr:flex fr:items-center fr:gap-2 fr:pr-2">
          {wall.toToday ? (
            <button
              type="button"
              {...pressAttributes("Calendar today")}
              onClick={wall.toToday}
              className={cn(
                BAND_CLASS,
                "fr:mr-1 fr:text-label fr:font-semibold",
              )}
            >
              {CALENDAR_WORDS.today}
            </button>
          ) : null}
          <Turn
            icon={"back"}
            label={
              month ? CALENDAR_WORDS.previousMonth : CALENDAR_WORDS.previousWeek
            }
            onPress={() => wall.turn(-1, month)}
          />
          <Turn
            icon={"open"}
            label={month ? CALENDAR_WORDS.nextMonth : CALENDAR_WORDS.nextWeek}
            onPress={() => wall.turn(1, month)}
          />
        </div>
      }
      letters={WEEKDAY_LETTERS}
      foot={
        beside ? undefined : (
          <button
            type="button"
            {...pressAttributes("Calendar pull")}
            aria-label={
              wall.open ? CALENDAR_WORDS.closeMonth : CALENDAR_WORDS.openMonth
            }
            aria-expanded={wall.open}
            onClick={() => wall.setOpen(!wall.open)}
            className={cn(
              "fr:grid fr:h-touch fr:w-full fr:cursor-pointer fr:place-items-center fr:border-0 fr:bg-transparent fr:p-0",
              FOCUS_INSIDE_CLASS,
            )}
          >
            <span
              aria-hidden="true"
              className="fr:block fr:h-1 fr:w-8 fr:rounded-full fr:bg-paper-ink-light-muted"
            />
          </button>
        )
      }
    >
      <div ref={box} onKeyDown={onKeyDown}>
        {drawn.map(({ days }) => (
          <WallWeek key={days[0]!.day}>
            {days.map((cell) => (
              <button
                key={cell.day}
                type="button"
                {...pressAttributes("Calendar day")}
                data-day={cell.day}
                tabIndex={cell === stop ? 0 : -1}
                aria-label={cell.label}
                aria-pressed={cell.picked}
                aria-current={cell.today ? "date" : undefined}
                onClick={() => wall.pick(cell.day)}
                className={cn(
                  "fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:transition-colors fr:hover:bg-paper-label-night",
                  FOCUS_INSIDE_CLASS,
                )}
              >
                <WallDay
                  number={cell.number}
                  dots={cell.dots}
                  outside={month && cell.outside}
                  today={cell.today}
                  picked={cell.picked}
                />
              </button>
            ))}
          </WallWeek>
        ))}
      </div>
    </Wall>
  );
}

function Turn({
  icon,
  label,
  onPress,
}: {
  icon: SymbolName;
  label: string;
  onPress: () => void;
}) {
  return (
    <HoverWord word={label}>
      <button
        type="button"
        {...pressAttributes(label)}
        aria-label={label}
        onClick={onPress}
        className={cn(BAND_CLASS, "fr:grid fr:size-8 fr:place-items-center")}
      >
        <Symbol name={icon} size="regular" />
      </button>
    </HoverWord>
  );
}

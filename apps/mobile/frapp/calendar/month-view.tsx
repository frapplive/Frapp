import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  CALENDAR_WORDS,
  calendarSchedule,
  shiftMonth,
  useCalendarMonth,
  type CalendarData,
  type MonthDay,
} from "@repo/hooks";
import { formatWeekdayDay, parseBareDateLocalNoon } from "@repo/formatting";
import { color, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { MonthDots, type MonthDot, type MonthDotsDay } from "../ui/month-dots";
import { ScheduleDayView } from "./schedule-view";

/** Sunday first: one letter each, as R2Phones draws them. */
function weekdayLetters(): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 10, 1 + index).toLocaleDateString(undefined, {
      weekday: "narrow",
    }),
  );
}

/** Up to three dots: the day's events by type colour, then one for tasks or a birthday. */
const MOST_DOTS = 3;

function dotsOf(day: MonthDay): MonthDot[] {
  const dots: MonthDot[] = day.events.map(({ color: key }) => key ?? "plain");
  if (day.tasks.length > 0 || day.birthdays.length > 0) dots.push("plain");
  return dots.slice(0, MOST_DOTS);
}

/**
 * Month on the phone (R2Phones, "Month"), web's `calendar/month-view.tsx`
 * with the cells' titles left to the list: a dot marks a day with something
 * on it, and the chosen day's events and tasks are listed under the grid by
 * the same rows Schedule draws.
 */
export function MonthView({
  data,
  now,
  month,
  onMonth,
  selected,
  onSelect,
}: {
  data: CalendarData;
  now: Date;
  month: string;
  onMonth: (month: string) => void;
  selected: string;
  onSelect: (day: string) => void;
}) {
  const grid = useCalendarMonth(data, now, month);
  const days: MonthDotsDay[][] = grid.weeks.map((week) =>
    week.map((day) => {
      const date =
        formatWeekdayDay(parseBareDateLocalNoon(day.day), now) ?? day.day;
      const things =
        day.events.length + day.tasks.length + day.birthdays.length;
      return {
        day: day.day,
        number: day.number,
        inMonth: day.inMonth,
        today: day.today,
        dots: dotsOf(day),
        label:
          things > 0
            ? `${date}: ${[
                ...day.events.map(({ event }) => event.name),
                day.tasks.length > 0
                  ? CALENDAR_WORDS.tasksDue(day.tasks.length)
                  : null,
              ]
                .filter(Boolean)
                .join(", ")}`
            : date,
      };
    }),
  );
  // The chosen day's rows: Schedule's rule, from that day, for that day.
  const chosen = useMemo(() => {
    const schedule = calendarSchedule({
      events: data.events,
      tasks: data.tasks,
      birthdays: data.birthdays,
      types: data.types,
      picks: { ...data.picks, required: false },
      invited: data.attendance.invited,
      required: data.attendance.required,
      from: selected,
      now,
    });
    return (
      schedule.days.find((entry) => entry.day === selected) ?? {
        day: selected,
        heading:
          formatWeekdayDay(parseBareDateLocalNoon(selected), now) ?? selected,
        date: "",
        rows: [],
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    data.events,
    data.tasks,
    data.birthdays,
    data.types,
    data.picks,
    data.attendance,
    selected,
  ]);

  return (
    <View style={styles.month}>
      <View style={[styles.head, styles.inset]}>
        <Text accessibilityRole="header" style={styles.title}>
          {grid.title}
        </Text>
        <IconButton
          symbol="back"
          label={CALENDAR_WORDS.previousMonth}
          onPress={() => onMonth(shiftMonth(month, -1))}
        />
        <IconButton
          symbol="open"
          label={CALENDAR_WORDS.nextMonth}
          onPress={() => onMonth(shiftMonth(month, 1))}
        />
      </View>
      <View style={styles.inset}>
        <MonthDots
          weekdays={weekdayLetters()}
          weeks={days}
          selected={selected}
          onSelect={onSelect}
        />
      </View>
      <ScheduleDayView entry={chosen} empty={CALENDAR_WORDS.nothingThisDay} />
    </View>
  );
}

const styles = StyleSheet.create({
  month: { gap: space[4] },
  // The grid and its title on the line a `Group` starts on.
  inset: { paddingHorizontal: size.screenInset },
  head: { flexDirection: "row", alignItems: "center", gap: space[1] },
  title: { ...text("title"), color: color.text, flex: 1 },
});

import { StyleSheet, Text, View } from "react-native";
import {
  CALENDAR_WORDS,
  isThisMonth,
  shiftMonth,
  useCalendarDay,
  useCalendarMonth,
  type CalendarData,
  type MonthDay,
  clearCalendarFilters,
} from "@repo/hooks";
import {
  formatWeekdayDay,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import { color, size, space, text } from "@repo/theme/phone";
import { IconButton } from "../ui/button";
import { EmptyPlace } from "../ui/empty-place";
import { MonthDots, type MonthDot, type MonthDotsDay } from "../ui/month-dots";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, Skeleton } from "../ui/states";
import { ScheduleDayView } from "./schedule-view";

/** Sunday first: one letter each, as R2Phones draws them. */
function weekdayLetters(): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 10, 1 + index).toLocaleDateString(undefined, {
      weekday: "narrow",
    }),
  );
}

/**
 * Up to three dots: one per event in its type's colour, then one plain dot
 * for the day's tasks and birthdays together.
 */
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
  onNew,
  unmet,
}: {
  data: CalendarData;
  now: Date;
  month: string;
  onMonth: (month: string) => void;
  selected: string;
  onSelect: (day: string) => void;
  /** New event on a day, for someone who may make one, and what stops it. */
  onNew?: (day: string) => void;
  unmet?: string | null;
}) {
  const grid = useCalendarMonth(data, now, month);
  const days: MonthDotsDay[][] = grid.weeks.map((week) =>
    week.map((day) => {
      const date =
        formatWeekdayDay(parseBareDateLocalNoon(day.day), now) ?? day.day;
      const said = [
        ...day.events.map(({ event }) => event.name),
        ...day.birthdays.map((birthday) => CALENDAR_WORDS.birthday(birthday)),
        day.tasks.length > 0 ? CALENDAR_WORDS.tasksDue(day.tasks.length) : null,
      ].filter(Boolean);
      return {
        day: day.day,
        number: day.number,
        inMonth: day.inMonth,
        today: day.today,
        dots: dotsOf(day),
        label: said.length > 0 ? `${date}: ${said.join(", ")}` : date,
      };
    }),
  );
  // The chosen day's rows, by the rule the dots are drawn from, so the two
  // never disagree (Required, a past day's open task, a day months ahead).
  const chosen = useCalendarDay(data, now, selected);

  const day = (
    <ScheduleDayView
      entry={chosen}
      empty={
        clearCalendarFilters(data) ? (
          <EmptyLine line={CALENDAR_WORDS.nothingFits} />
        ) : (
          <EmptyPlace
            place="day"
            onAdd={onNew ? () => onNew(selected) : undefined}
            unmet={unmet}
          />
        )
      }
      waiting={data.loading || data.tasksLoading}
    />
  );

  return (
    <View style={styles.month}>
      <View style={[styles.head, styles.inset]}>
        <Text accessibilityRole="header" style={styles.title}>
          {grid.title}
        </Text>
        {/* Beside the arrows, which stay where they are as it comes and
            goes: the month stays where it was left (#8644), so this is the
            way home. */}
        {isThisMonth(month, now) ? null : (
          <View style={styles.today}>
            <LinkButton
              label={CALENDAR_WORDS.today}
              track="month-view: today"
              onPress={() => {
                onMonth(localIsoDate(now));
                onSelect(localIsoDate(now));
              }}
            />
          </View>
        )}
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
      {data.loading ? (
        <Skeleton label={CALENDAR_WORDS.loading}>{day}</Skeleton>
      ) : (
        day
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  month: { gap: space[4] },
  // The grid and its title on the line a `Group` starts on.
  inset: { paddingHorizontal: size.screenInset },
  head: { flexDirection: "row", alignItems: "center", gap: space[1] },
  title: { ...text("title"), color: color.text, flex: 1 },
  today: { paddingHorizontal: space[2] },
});

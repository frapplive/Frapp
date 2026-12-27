import { Platform, StyleSheet, Text, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import {
  formatDayWords,
  localClock,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { color, space, text } from "@repo/theme/phone";
import { DateField, formatTimeLabel, TimeField } from "../ui/date-field";
import { useAccent } from "@repo/ui/phone/around";
import { LinkButton } from "@repo/ui/phone/link-button";
import { PickRow } from "./form-rows";

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * A day and a time as a row says them (#7976): "Today, 9:00 PM",
 * "Tomorrow", "Friday, 6:30 PM", "December 18". Written out as Paul asks
 * (Today, Tomorrow, the weekday within the week, else the date), never
 * abbreviated, and short enough to sit beside the row's name.
 */
export function whenRowWords(
  day: string | null,
  time: string | null,
  now: Date = new Date(),
): string | null {
  const at = day ? parseBareDateLocalNoon(day) : null;
  const dayWords = at ? formatDayWords(at, now) : "";
  const shown = dayWords
    ? dayWords.charAt(0).toUpperCase() + dayWords.slice(1)
    : "";
  const clock = time && TIME.test(time) ? formatTimeLabel(time) : "";
  if (shown && clock) return `${shown}, ${clock}`;
  return shown || clock || null;
}

/** `HH:mm` on a fixed day, for the time picker. */
function timeOnADay(time: string | null, anchor: string): Date {
  const match = TIME.exec(time ?? "") ?? TIME.exec(anchor);
  return match
    ? new Date(2023, 0, 1, Number(match[1]), Number(match[2]))
    : new Date(2023, 0, 1, 19);
}

/**
 * A pick row for a day and its time: Due, Starts, an event's last day
 * (#7976). Its value is the day and time written out, and it opens one
 * bubble right under itself with everything about when: on an iPhone the
 * month to tap a day in and the time beside it, as Apple Calendar and
 * Reminders do; on Android a day and a time that open the system's own
 * dialogs. `clear` is its last line ("No due date"), which takes the place
 * of the × that used to sit in the row.
 *
 * `time` is left out for a day alone (an all-day event's last day); `day`
 * is left out for a time alone (a timed event's end).
 */
export function WhenRow({
  title,
  day,
  time,
  onDay,
  onTime,
  placeholder,
  min,
  timeAnchor = "19:00",
  clear,
  clearTime,
  startOpen,
  now,
}: {
  title: string;
  /** The day, `YYYY-MM-DD`, or `null` while none is picked. */
  day?: string | null;
  /** The time, `HH:mm`, or `null` while none is picked. */
  time?: string | null;
  onDay?: (day: string) => void;
  onTime?: (time: string) => void;
  /** What the row says while nothing is picked: "Add a day". */
  placeholder?: string;
  /** The first day that can be picked. */
  min?: string;
  /** Where the time opens while none is picked: an end follows its start. */
  timeAnchor?: string;
  /** The bubble's last line, which takes the value off: "No due date". */
  clear?: { label: string; onPress: () => void };
  /** Takes the time off and keeps the day: "Take off the time". */
  clearTime?: { label: string; onPress: () => void };
  startOpen?: boolean;
  /** Today, for a test or a gallery that must not move. */
  now?: Date;
}) {
  const accent = useAccent();
  const today = now ?? new Date();
  const picksDay = day !== undefined && onDay !== undefined;
  // A time goes with a day once there is one, or on its own.
  const picksTime =
    time !== undefined && onTime !== undefined && (!picksDay || !!day);
  const at = (day ? parseBareDateLocalNoon(day) : null) ?? today;
  const minimumDate = (min ? parseBareDateLocalNoon(min) : null) ?? undefined;
  const ios = Platform.OS === "ios";
  return (
    <PickRow
      title={title}
      value={whenRowWords(day ?? null, time ?? null, today)}
      placeholder={placeholder}
      startOpen={startOpen}
    >
      {(close) => (
        <View style={styles.body}>
          {picksDay && ios ? (
            <DateTimePicker
              value={at}
              mode="date"
              display="inline"
              themeVariant="dark"
              accentColor={accent.text}
              minimumDate={minimumDate}
              // Each day tapped is the value at once; turning the month
              // also reports a change, so a change can't close the bubble.
              onValueChange={(_event, picked) => {
                const next = localIsoDate(picked);
                if (next === day) return;
                selectionHaptic();
                onDay(next);
              }}
            />
          ) : null}
          {picksDay && !ios ? (
            <View style={styles.line}>
              <Text style={styles.name}>{title}</Text>
              <DateField
                size="small"
                label={title}
                placeholder={placeholder}
                value={day ?? null}
                min={min}
                onChange={onDay}
              />
            </View>
          ) : null}
          {picksTime ? (
            <View style={styles.line}>
              <Text style={styles.name}>{WHEN_ROW_WORDS.time}</Text>
              {ios && !time ? (
                // No time yet: iOS's picker always shows one, which would
                // read as set, so a time is added on purpose.
                <LinkButton
                  label={WHEN_ROW_WORDS.addTime}
                  onPress={() => onTime(timeAnchor)}
                />
              ) : ios ? (
                <DateTimePicker
                  value={timeOnADay(time ?? null, timeAnchor)}
                  mode="time"
                  display="compact"
                  themeVariant="dark"
                  accentColor={accent.text}
                  onValueChange={(_event, picked) => {
                    const next = localClock(picked);
                    if (next !== time) onTime(next);
                  }}
                />
              ) : (
                <TimeField
                  size="small"
                  label={WHEN_ROW_WORDS.time}
                  placeholder={WHEN_ROW_WORDS.addTime}
                  value={time ?? null}
                  anchor={timeAnchor}
                  onChange={onTime}
                />
              )}
            </View>
          ) : null}
          {clearTime && time ? (
            <View style={styles.clear}>
              <LinkButton
                track="when-row: clear time label"
                label={clearTime.label}
                onPress={clearTime.onPress}
              />
            </View>
          ) : null}
          {clear ? (
            <View style={styles.clear}>
              <LinkButton
                track="when-row: clear label"
                label={clear.label}
                onPress={() => {
                  clear.onPress();
                  close();
                }}
              />
            </View>
          ) : null}
        </View>
      )}
    </PickRow>
  );
}

/** The bubble's own words. */
const WHEN_ROW_WORDS = { time: "Time", addTime: "Add a time" } as const;

const styles = StyleSheet.create({
  body: { gap: space[2], padding: space[1.5] },
  line: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
    minHeight: space[10],
  },
  name: { ...text("label"), color: color.text },
  clear: { alignSelf: "flex-start" },
});

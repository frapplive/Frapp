import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  color,
  eventTypeColor,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { useAccent } from "./provider";

/**
 * A month of dots (R2Phones, "Month"), web's `ui/month-grid.tsx` on the
 * phone, where a cell has no room for titles: a dot marks a day with
 * something on it (one per event in its type's colour, one plain dot for
 * the day's tasks and birthdays, three at most), and the chosen
 * day is listed below the grid by its screen (Partiful, Apple Calendar).
 * Today's number wears the chapter's colour; the chosen day sits on the
 * held grey.
 */
export type MonthDot = keyof typeof eventTypeColor | "plain";

export type MonthDotsDay = {
  day: string;
  number: string;
  inMonth: boolean;
  today: boolean;
  /** Up to three: its events', then one for its tasks and birthdays. */
  dots: readonly MonthDot[];
  /** What the day says aloud. */
  label: string;
};

export function MonthDots({
  weekdays,
  weeks,
  selected,
  onSelect,
}: {
  /** One letter a day, Sunday first: "S", "M", … */
  weekdays: readonly string[];
  weeks: readonly (readonly MonthDotsDay[])[];
  selected: string;
  onSelect: (day: string) => void;
}) {
  const accent = useAccent();
  return (
    <View style={styles.grid}>
      <View style={styles.week}>
        {weekdays.map((weekday, index) => (
          <Text key={`${weekday}-${index}`} style={styles.weekday}>
            {weekday}
          </Text>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]?.day} style={styles.week}>
          {week.map((day) => {
            const held = day.day === selected;
            return (
              <Pressable
                key={day.day}
                accessibilityRole="button"
                accessibilityLabel={day.label}
                accessibilityState={{ selected: held }}
                onPress={() => onSelect(day.day)}
                style={({ pressed }) => [styles.day, pressed && styles.pressed]}
              >
                <View style={[styles.number, held && styles.held]}>
                  <Text
                    style={[
                      styles.numberText,
                      !day.inMonth && styles.outside,
                      day.today && { color: accent.text },
                    ]}
                  >
                    {day.number}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {day.dots.map((dot, index) => (
                    <View
                      key={index}
                      style={[
                        styles.dot,
                        {
                          backgroundColor:
                            dot === "plain"
                              ? color.textMuted
                              : eventTypeColor[dot],
                        },
                      ]}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space[1] },
  week: { flexDirection: "row" },
  weekday: {
    ...text("small"),
    color: color.textMuted,
    flex: 1,
    textAlign: "center",
  },
  day: {
    flex: 1,
    alignItems: "center",
    gap: space[0.5],
    minHeight: size.touch,
    paddingVertical: space[0.5],
  },
  pressed: { opacity: opacity.pressed },
  number: {
    width: size.faceMedium,
    height: size.faceMedium,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  held: { backgroundColor: color.held },
  numberText: {
    ...text("body", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  outside: { color: color.textOff },
  dots: { flexDirection: "row", gap: space[0.5], height: size.monthDot },
  dot: {
    width: size.monthDot,
    height: size.monthDot,
    borderRadius: radius.full,
  },
});

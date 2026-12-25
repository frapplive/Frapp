import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { pressTag } from "./press-name";
import { Symbol } from "./symbol";

/**
 * A list of days (R2Phones, R15Required), web's `ui/day-list.tsx` on the
 * phone: each day's name and date on one line over its rows, as the boards
 * draw a day ("Today  Thursday, December 3"), where web puts them in a
 * column beside the rows.
 */
export function DaySection({
  heading,
  date,
  above,
  children,
}: {
  /** "Today", "Saturday". */
  heading: string;
  /** "Thursday, December 3", "December 5", or nothing. */
  date?: string;
  /** A quiet line above the rows: a birthday. */
  above?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text
        accessibilityRole="header"
        style={styles.heading}
        accessibilityLabel={date ? `${heading}, ${date}` : heading}
      >
        <Text style={styles.headingText}>{heading}</Text>
        {date ? <Text style={styles.date}>{`  ${date}`}</Text> : null}
      </Text>
      {above}
      {children}
    </View>
  );
}

/**
 * A task's circle: empty while it is open (R2Phones). Red once it is
 * late; brighter for one due today, so today's tasks stand out from the
 * days ahead without a word (a status never takes the chapter accent).
 * Ticked once it is done, in a checkbox's ticked look (`ui/checkbox.tsx`).
 */
export function TaskCircle({
  overdue = false,
  today = false,
  done = false,
}: {
  overdue?: boolean;
  today?: boolean;
  done?: boolean;
}) {
  if (done) {
    return (
      <View
        style={[styles.circle, styles.circleDone]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        <Symbol name="check" size="small" tint={color.onMainButton} />
      </View>
    );
  }
  return (
    <View
      style={[
        styles.circle,
        {
          borderColor: overdue
            ? color.bad
            : today
              ? color.text
              : color.controlMark,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

/**
 * The circle as a press, web's `CircleButton`: Mark done on one's own task,
 * Mark joined on the board's row.
 */
export function CircleButton({
  label,
  track,
  overdue,
  done,
  disabled = false,
  onPress,
}: {
  /** What a press does, and to whose or which. */
  label: string;
  /** The name its presses are recorded under. */
  track: string;
  overdue?: boolean;
  done?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(track)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={space[2]}
      onPress={onPress}
    >
      <TaskCircle overdue={overdue} done={done} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  // On the line a `Group` starts on (`screenInset`), as R2Phones draws it.
  heading: { paddingHorizontal: size.screenInset },
  headingText: { ...text("label", "semibold"), color: color.text },
  date: { ...text("label"), color: color.textMuted },
  circle: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.full,
    borderWidth: 2,
  },
  circleDone: {
    alignItems: "center",
    justifyContent: "center",
    borderColor: color.mainButton,
    backgroundColor: color.mainButton,
  },
});

import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, size, space, text } from "@repo/theme/phone";
import { ChoiceMark } from "@repo/ui/phone/choice-mark";
import { pressTag } from "@repo/ui/phone/press-name";

/**
 * A list of days (R2Phones, R15Required), web's `ui/day-list.tsx` on the
 * phone: each day's name and date on one line over its rows, as the boards
 * draw a day ("Today  Thursday, December 3"), where web puts them in a
 * column beside the rows.
 */
export function DaySection({
  heading,
  date,
  children,
}: {
  /** "Today", "Saturday". */
  heading: string;
  /** "Thursday, December 3", "December 5", or nothing. */
  date?: string;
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
      {children}
    </View>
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
  done = false,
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
      <ChoiceMark shape="round" checked={done} late={overdue} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2.5] },
  // On the line a `Group` starts on (`screenInset`), as R2Phones draws it.
  heading: { paddingHorizontal: size.screenInset },
  headingText: { ...text("title", "bold"), color: color.text },
  date: { ...text("label"), color: color.textMuted },
});

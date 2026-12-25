import { type ReactNode, useRef } from "react";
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
import { type MenuEntry, useThingMenu } from "./menu";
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
 * One row of a day: the time, the thing's name over one meta line, and a
 * trailing thing. An event wears its type's colour as a rail down the row's
 * edge; a task leads with its circle (`lead`) instead.
 */
export function TimeRow({
  time,
  color: typeColor,
  lead,
  title,
  meta,
  trailing,
  onOpen,
  onPressIn,
  label,
  menu,
  outline = null,
  outlineWord,
}: {
  time?: string;
  /** The event type's colour key; `null` draws the rail in the line's grey. */
  color?: keyof typeof eventTypeColor | null;
  lead?: ReactNode;
  title: string;
  meta?: string;
  trailing?: ReactNode;
  onOpen?: () => void;
  /** A finger has landed on the row (`Row`'s `onPressIn`). */
  onPressIn?: () => void;
  label?: string;
  /** The thing's menu: a long press opens it (an event's ⋯, #7897). */
  menu?: readonly MenuEntry[];
  /**
   * On now (green outline and wash) or starting soon (a plain outline): a
   * sign, not words (Paul, 2026-12-14), web's `TimeRow` `outline`.
   */
  outline?: "live" | "soon" | null;
  /** The outline's meaning, read to a screen reader after the title. */
  outlineWord?: string;
}) {
  const said = outline && outlineWord ? `${title}, ${outlineWord}` : title;
  const named = label ?? (meta ? `${said}, ${meta}` : said);
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: named, box });
  const words = (
    <>
      {time !== undefined ? (
        <>
          <View
            style={[
              styles.rail,
              {
                backgroundColor: typeColor
                  ? eventTypeColor[typeColor]
                  : color.lineStrong,
              },
            ]}
          />
          <Text style={styles.time}>{time}</Text>
        </>
      ) : null}
      {lead ? <View style={styles.lead}>{lead}</View> : null}
      <View style={styles.words}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={styles.meta}>
            {meta}
          </Text>
        ) : null}
      </View>
    </>
  );
  return (
    <View
      ref={box}
      collapsable={false}
      style={[
        styles.row,
        outline === "live" && styles.live,
        outline === "soon" && styles.soon,
      ]}
    >
      {onOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={named}
          {...thing.actions}
          onPress={onOpen}
          onPressIn={onPressIn}
          onLongPress={thing.onLongPress}
          style={({ pressed }) => [
            styles.press,
            (pressed || thing.isOpen) && styles.pressed,
          ]}
        >
          {words}
        </Pressable>
      ) : (
        <View style={styles.press} accessible accessibilityLabel={named}>
          {words}
        </View>
      )}
      {trailing ? (
        onOpen ? (
          // The row's press reaches to its edge, as `Row`'s does; a control
          // inside takes its own. Not one accessible element, so that
          // control stays reachable.
          <Pressable
            accessible={false}
            onPress={onOpen}
            style={({ pressed }) => [
              styles.trailing,
              pressed && styles.pressed,
            ]}
          >
            {trailing}
          </Pressable>
        ) : (
          <View style={styles.trailing}>{trailing}</View>
        )
      ) : null}
      {thing.node}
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: size.rowLarge,
    paddingRight: space[3.5],
  },
  press: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingLeft: space[3.5],
    paddingVertical: space[2],
  },
  pressed: { opacity: opacity.pressed },
  live: {
    backgroundColor: color.okWash,
    borderWidth: 1,
    borderColor: color.okEdge,
  },
  soon: { borderWidth: 1, borderColor: color.lineStrong },
  rail: {
    position: "absolute",
    left: 0,
    top: space[2],
    bottom: space[2],
    width: size.rail,
    borderRadius: radius.full,
  },
  time: {
    ...text("label", "semibold"),
    color: color.text,
    width: size.timeColumn,
    fontVariant: ["tabular-nums"],
  },
  lead: { alignItems: "center" },
  words: { flex: 1, minWidth: 0 },
  title: { ...text("bodyLarge", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: space[2],
  },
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

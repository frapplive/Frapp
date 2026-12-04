import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, eventTypeColor, radius, size, space, text } from "../theme";
import { useAccent } from "./provider";
import { Symbol } from "./symbol";
import { touchReach } from "./touch";

export type ChipTone = "plain" | "on" | "ok";

type ChipProps = {
  label: string;
  /** `on` is the chapter's colour: selected, or on. `ok` is the rare boxed state. */
  tone?: ChipTone;
  /** A dot in a type's colour (`EventDot`), a small face, a symbol. */
  lead?: ReactNode;
  /** Makes the chip a button: a filter that turns on and off. */
  onPress?: () => void;
  /** With `onPress`: whether it is on. It then wears the chapter's colour. */
  pressed?: boolean;
  /** Makes it a picked chip: a pill with an X that takes the value away. */
  onRemove?: () => void;
  /** The X's name: "Remove Jordan Ellis". Required with `onRemove`. */
  removeLabel?: string;
};

/**
 * A chip. States are squared and controls are round:
 *
 * - a **state** chip says something about a thing (a role, a type, "Draft")
 *   and is squared;
 * - a **picked** chip is a value someone chose and can take away (a person
 *   on a task, a filter that is on) and is a pill with an X.
 *
 * Status is a symbol, never a chip (principle 7).
 */
export function Chip({
  label,
  tone = "plain",
  lead,
  onPress,
  pressed,
  onRemove,
  removeLabel,
}: ChipProps) {
  const accent = useAccent();
  const shown: ChipTone = pressed ? "on" : tone;
  const ink =
    shown === "on" ? accent.text : shown === "ok" ? color.ok : color.text;
  const look = onRemove
    ? styles.picked
    : [
        styles.state,
        shown === "on" && {
          borderColor: accent.border,
          backgroundColor: accent.subtleBg,
        },
        shown === "ok" && styles.ok,
      ];
  const words = (
    <>
      {lead}
      <Text
        numberOfLines={1}
        style={[styles.label, { color: onRemove ? color.text : ink }]}
      >
        {label}
      </Text>
    </>
  );
  if (onPress && !onRemove) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: pressed }}
        hitSlop={touchReach(size.chip)}
        onPress={onPress}
        style={({ pressed: down }) => [
          styles.chip,
          look,
          down && !pressed && styles.down,
        ]}
      >
        {words}
      </Pressable>
    );
  }
  return (
    <View style={[styles.chip, look]}>
      {words}
      {onRemove ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
          hitSlop={touchReach(REMOVE_SIZE, REMOVE_SIZE)}
          onPress={onRemove}
          style={({ pressed: down }) => [styles.remove, down && styles.down]}
        >
          <Symbol name="close" size="small" tint={color.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The dot a chip or a row leads with, in an event type's colour. */
export function EventDot({
  type,
}: {
  /** The event type's colour key (`eventTypeColor` in the tokens). */
  type: keyof typeof eventTypeColor;
}) {
  return (
    <View
      style={[styles.dot, { backgroundColor: eventTypeColor[type] }]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

/** A chip's remove symbol, drawn small inside the chip; it reaches 44. */
const REMOVE_SIZE = space[5];

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space[1.5],
    height: size.chip,
    borderWidth: 1,
    flexShrink: 0,
  },
  state: {
    paddingHorizontal: space[2.5],
    borderRadius: radius.chip,
    borderColor: color.lineStrong,
  },
  ok: { borderColor: color.okEdge, backgroundColor: color.okWash },
  picked: {
    paddingLeft: space[2.5],
    paddingRight: space[1],
    borderRadius: radius.full,
    borderColor: color.lineStrong,
    backgroundColor: color.fillField,
  },
  down: { backgroundColor: color.fillActive },
  label: { ...text("meta", "semibold") },
  remove: {
    width: REMOVE_SIZE,
    height: REMOVE_SIZE,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: space[2], height: space[2], borderRadius: radius.full },
});

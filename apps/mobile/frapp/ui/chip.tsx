import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  color,
  eventTypeColor,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { emojiText } from "./emoji";
import { pressTag } from "./press-name";
import { useAccent } from "./provider";
import { Symbol } from "./symbol";
import { touchReach } from "./touch";

type ChipTone = "plain" | "on" | "ok";

/**
 * A chip that is a control (it toggles, or it holds a pick with an X) is
 * drawn 32 tall, the phone's small control (#8315); its X is 20 across. A
 * touch answers across 44. A chip that toggles keeps a sideways reach, for
 * one short word ("All").
 */
const TOGGLE_REACH = touchReach(size.controlSmall, { sideways: space[2] });
const REMOVE_REACH = touchReach(size.icon, { width: size.icon });

type ChipProps = {
  label: string;
  /**
   * The name its presses are recorded under (#8313). A chip's words are
   * often a member's name or a filter's value, so they never are: an
   * unnamed chip is recorded unnamed.
   */
  track?: string;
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
  /**
   * With `onRemove`: the picked value is wrong, so the chip is red, as web's
   * `wrong` is: an invite's address that isn't one (R15Directory).
   */
  wrong?: boolean;
  /**
   * A role's own colour (#7833): its border and words wear it, as web's
   * role pills do. Not with `tone` or `wrong`.
   */
  tint?: string | null;
  /**
   * With `tint`: a fill under it, for the one chip that leads (a member's
   * title, `roleChipFill` in `@repo/theme/role-tint`), as web's `wash`.
   */
  wash?: string | null;
};

/**
 * A chip. States are squared and controls are round:
 *
 * - a **state** chip says something about a thing (a role, a type, "Draft")
 *   and is squared, 26 tall with a faint edge: a fact, not a control;
 * - a **picked** chip is a value someone chose and can take away (a person
 *   on a task, a filter that is on) and is a pill with an X, and a chip
 *   that **toggles** is a pill too: both are small controls, 32 tall in the
 *   one control fill (#8315).
 *
 * Status is a symbol, never a chip.
 */
export function Chip({
  label,
  track,
  tone = "plain",
  lead,
  onPress,
  pressed,
  onRemove,
  removeLabel,
  wrong = false,
  tint = null,
  wash = null,
}: ChipProps) {
  const accent = useAccent();
  const shown: ChipTone = pressed ? "on" : tone;
  const ink =
    shown === "on" ? accent.text : shown === "ok" ? color.ok : color.text;
  const control = onRemove !== undefined || onPress !== undefined;
  const look = onRemove
    ? [styles.control, styles.picked, wrong && styles.wrong]
    : [
        control ? [styles.control, styles.toggle] : styles.state,
        shown === "on" && {
          borderColor: control ? color.clear : accent.border,
          backgroundColor: accent.subtleBg,
        },
        shown === "ok" && styles.ok,
      ];
  const tinted =
    tint && !wrong
      ? wash
        ? { borderColor: tint, backgroundColor: wash }
        : { borderColor: tint }
      : null;
  const words = (
    <>
      {lead}
      <Text
        // The real characters, where an emoji in it is drawn as an image.
        accessibilityLabel={label}
        numberOfLines={1}
        style={[
          control ? styles.controlLabel : styles.label,
          {
            color:
              tint && !wrong
                ? tint
                : onRemove
                  ? wrong
                    ? color.bad
                    : color.text
                  : ink,
          },
        ]}
      >
        {/* An emoji in it is drawn as its image, as a row's title is: a
            reaction's tab (#6627). */}
        {emojiText(label, "meta")}
      </Text>
    </>
  );
  if (onPress && !onRemove) {
    return (
      <Pressable
        {...pressTag(track)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: pressed }}
        hitSlop={TOGGLE_REACH}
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
    <View style={[styles.chip, look, tinted]}>
      {words}
      {onRemove ? (
        <Pressable
          {...pressTag(track ? `${track}: remove` : "Remove chip")}
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
          hitSlop={REMOVE_REACH}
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
  // A chip that is a control: the small control's height and the one
  // control fill, its edge kept clear so a wrong pick can draw one.
  control: {
    height: size.controlSmall,
    borderColor: color.clear,
    backgroundColor: color.fillControl,
  },
  toggle: { paddingHorizontal: space[3], borderRadius: radius.full },
  ok: { borderColor: color.okEdge, backgroundColor: color.okWash },
  picked: {
    paddingLeft: space[3],
    paddingRight: space[1.5],
    borderRadius: radius.full,
    // A long picked value (a task's whole title) is cut short to its line,
    // so its X stays in reach (#7997).
    flexShrink: 1,
    maxWidth: "100%",
  },
  wrong: { borderColor: color.badEdge },
  down: { backgroundColor: color.fillControlPressed },
  label: { ...text("meta", "semibold"), flexShrink: 1 },
  controlLabel: { ...text("label", "semibold"), flexShrink: 1 },
  remove: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
  },
});

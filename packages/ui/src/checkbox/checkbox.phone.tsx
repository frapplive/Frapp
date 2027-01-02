import { opacity, size } from "@repo/theme/phone";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { ChoiceMark } from "../choice-mark/choice-mark.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { checkboxLook } from "./checkbox.look";
import { touchReach } from "../touch/touch.phone";
import type { CheckboxProps, RadioProps } from "./checkbox.model";

const ui = phoneLook(checkboxLook);

/** A mark with no words beside it is narrower than a finger. */
const ALONE_REACH = touchReach(size.touch, { width: size.icon });

/** The mark, then its words: the whole row takes the press. */
function MarkedRow({
  shape,
  checked,
  disabled = false,
  quiet = false,
  track,
  lead,
  words,
  wordless = false,
  testID,
  onPress,
}: {
  shape: "square" | "round";
  checked: boolean;
  disabled?: boolean;
  quiet?: boolean;
  track?: string;
  lead?: ReactNode;
  words: string;
  wordless?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  const frame = ui("frame", { at: "row" });
  return (
    <Pressable
      {...pressTag(track ?? words, disabled ? "greyed" : undefined)}
      accessibilityRole={shape === "square" ? "checkbox" : "radio"}
      accessibilityLabel={words}
      accessibilityState={{ checked, disabled }}
      testID={testID ?? frame.testID}
      disabled={disabled}
      hitSlop={wordless ? ALONE_REACH : undefined}
      onPress={() => {
        // The answer already given, pressed again: nothing changes.
        if (shape === "round" && checked) return;
        selectionHaptic();
        onPress();
      }}
      style={({ pressed }) => [
        frame.style,
        styles.row,
        pressed && styles.pressed,
      ]}
    >
      <ChoiceMark shape={shape} checked={checked} disabled={disabled} />
      {lead}
      {wordless ? null : (
        <Text {...ui("words", { ink: quiet ? "quiet" : undefined })}>
          {words}
        </Text>
      )}
    </Pressable>
  );
}

export function Checkbox({
  checked,
  onCheckedChange,
  children,
  ...row
}: CheckboxProps & {
  /** Before the words: an event type's dot. */
  lead?: ReactNode;
  /** The words it answers. */
  children: string;
  /**
   * The words are its name only, not drawn: a box at the head of a row that
   * names it already.
   */
  wordless?: boolean;
  /** For an end-to-end flow that ticks it. */
  testID?: string;
}) {
  return (
    <MarkedRow
      {...row}
      shape="square"
      checked={checked}
      words={children}
      onPress={() => onCheckedChange(!checked)}
    />
  );
}

/**
 * Its group is a `radiogroup` view around the answers. Options with nothing to
 * tick beside them are a `PickerList`, which checks the picked row at its end.
 */
export function Radio({
  checked,
  onPick,
  track,
  children,
}: RadioProps & {
  /** The words it answers. */
  children: string;
}) {
  return (
    <MarkedRow
      shape="round"
      checked={checked}
      track={track}
      words={children}
      onPress={onPick}
    />
  );
}

const styles = StyleSheet.create({
  row: { minHeight: size.touch },
  pressed: { opacity: opacity.pressed },
});

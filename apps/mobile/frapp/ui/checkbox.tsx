import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { selectionHaptic } from "@/lib/haptics";
import { color, opacity, size, space, text } from "../theme";
import { ChoiceMark } from "./choice-mark";
import { pressTag } from "./press-name";

/**
 * A checkbox: one thing agreed to or picked, with its words beside it (the
 * boards' `.ck.sq`; web's `ui/checkbox.tsx`). Empty is a ring; ticked is the
 * main button's white with a dark tick, never the chapter's colour, because
 * a tick here is an answer given, not a thing that is on. First needed by
 * Calendar's "Shown on Calendar" sheet (R2Phones, #7002).
 *
 * The whole row takes the press, words and all, as web's label does.
 */
export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  lead,
  children,
  track,
  wordless = false,
  struck = false,
  testID,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Before the words: an event type's dot. */
  lead?: ReactNode;
  /** The words it answers. */
  children: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  /**
   * The words are its name only, not drawn: a box at the head of a row that
   * names it already (the Directory's give-a-role mode, R8Bulk).
   */
  wordless?: boolean;
  /**
   * The words are struck through and muted: a step that is done (a task's
   * steps, #7914), as web's `line-through` span draws it.
   */
  struck?: boolean;
  /** For an end-to-end flow that ticks it (the Terms box, `terms-checkbox`). */
  testID?: string;
}) {
  return (
    <MarkedRow
      shape="square"
      checked={checked}
      disabled={disabled}
      track={track ?? children}
      lead={lead}
      words={children}
      wordless={wordless}
      struck={struck}
      testID={testID}
      onPress={() => {
        selectionHaptic();
        onCheckedChange(!checked);
      }}
    />
  );
}

/**
 * One answer of several where only one is picked: the round mark, the
 * same row as a `Checkbox`. Its group is a `radiogroup` view around them.
 * First needed by the invite's base role (#8315), where it sits over the
 * roles' ticks so the two read as one list. Options with nothing to tick
 * beside them are a `PickerList` or a `RadioGroup`, which check the picked
 * row at its end.
 */
export function Radio({
  checked,
  onPick,
  children,
  track,
}: {
  checked: boolean;
  onPick: () => void;
  /** The words it answers. */
  children: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
}) {
  return (
    <MarkedRow
      shape="round"
      checked={checked}
      track={track ?? children}
      words={children}
      onPress={() => {
        if (checked) return;
        selectionHaptic();
        onPick();
      }}
    />
  );
}

/** The row a `Checkbox` and a `Radio` are: the mark, then its words. */
function MarkedRow({
  shape,
  checked,
  disabled = false,
  track,
  lead,
  words,
  wordless = false,
  struck = false,
  testID,
  onPress,
}: {
  /** `square` for a checkbox, `round` for a radio. */
  shape: "square" | "round";
  checked: boolean;
  disabled?: boolean;
  track: string;
  lead?: ReactNode;
  words: string;
  wordless?: boolean;
  struck?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(track, disabled ? "greyed" : undefined)}
      accessibilityRole={shape === "square" ? "checkbox" : "radio"}
      accessibilityLabel={words}
      accessibilityState={{ checked, disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        disabled && styles.off,
        pressed && styles.pressed,
      ]}
    >
      <ChoiceMark shape={shape} checked={checked} />
      {lead}
      {wordless ? null : (
        <Text style={[styles.words, struck && styles.struck]}>{words}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.touch,
  },
  off: { opacity: opacity.disabled },
  pressed: { opacity: opacity.pressed },
  words: { ...text("body"), color: color.text, flexShrink: 1 },
  struck: { color: color.textMuted, textDecorationLine: "line-through" },
});

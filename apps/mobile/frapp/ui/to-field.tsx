import { useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
} from "react-native";
import { color, entryText, radius, size, space, text } from "@repo/theme/phone";
import { entryPaint, onKeyboardButton } from "./field";
import { useAccent } from "@repo/ui/phone/around";

/**
 * A "To" line: its word, the picked ones as chips, and the box to type the
 * next in, all inside one field that grows a line at a time (Mail's, and
 * Messages'). New message's people (#7898) and the invite's addresses
 * (#8315). It is a text field's look: the control's one fill, no outline at
 * rest, the chapter's colour on its edge while it is typed in. A press
 * anywhere in it is a press in its box; Backspace in an empty box takes the
 * last chip back.
 */
export function ToField({
  label,
  inputLabel,
  chips,
  inputRef,
  onBackspaceEmpty,
  onFocus,
  onBlur,
  ...input
}: {
  /** Its word, drawn first in the line: "To". */
  label: string;
  /** What a screen reader calls the box: "Email addresses". */
  inputLabel: string;
  /** The chips picked so far, each a `Chip` with an X. */
  chips: ReactNode;
  /** For a screen that focuses the box itself. */
  inputRef?: RefObject<TextInput | null>;
  /** Backspace with nothing typed: takes the last chip back. */
  onBackspaceEmpty?: () => void;
} & Omit<TextInputProps, "style" | "accessibilityLabel" | "ref">) {
  const accent = useAccent();
  const [focused, setFocused] = useState(false);
  const own = useRef<TextInput>(null);
  const box = inputRef ?? own;
  return (
    <Pressable
      accessible={false}
      onPress={() => box.current?.focus()}
      style={[styles.to, focused && { borderColor: accent.text }]}
    >
      <Text
        style={styles.label}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {label}
      </Text>
      {chips}
      <TextInput
        {...input}
        ref={box}
        accessibilityLabel={inputLabel}
        onKeyPress={(event) => {
          if (event.nativeEvent.key === "Backspace" && !input.value) {
            onBackspaceEmpty?.();
          }
          input.onKeyPress?.(event);
        }}
        onSubmitEditing={onKeyboardButton(input.onSubmitEditing)}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        {...entryPaint(accent)}
        style={styles.input}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // A text field's fill and, on one line, its pill; the corner holds as the
  // chips wrap, so several lines are a box, not a stretched capsule.
  to: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
    minHeight: size.controlLarge,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[1.5],
    borderRadius: radius.fieldGrows,
    borderWidth: 1,
    borderColor: color.clear,
    backgroundColor: color.fillControl,
  },
  label: { ...text("label"), color: color.textMuted, paddingRight: space[1] },
  input: {
    flexGrow: 1,
    flexShrink: 1,
    // Room to type beside the last chip before the line wraps.
    minWidth: "30%",
    // The chips' height (a small control, #8315), so a line holds both.
    height: size.controlSmall,
    padding: 0,
    ...entryText("body"),
    color: color.text,
  },
});

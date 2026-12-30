import { useRef, type RefObject } from "react";
import { Pressable, Text, TextInput, type TextInputProps } from "react-native";
import { useAccent } from "../around/around.phone";
import { entryPaint, onKeyboardButton } from "../entry-paint/entry-paint.phone";
import { useControl } from "../field-control/field-control.phone";
import { chapterLook, phoneLook } from "../look/phone";
import { toFieldLook } from "./to-field.look";
import type { ToFieldProps } from "./to-field.model";

const ui = phoneLook(toFieldLook);
const useLook = chapterLook(toFieldLook);

export function ToField({
  label,
  inputLabel,
  chips,
  inputRef,
  onBackspaceEmpty,
  closed = false,
  ...input
}: ToFieldProps & {
  /** For a screen that focuses the box itself. */
  inputRef?: RefObject<TextInput | null>;
} & Omit<
    TextInputProps,
    keyof ToFieldProps | "style" | "accessibilityLabel" | "ref"
  >) {
  const { picks, onFocus, onBlur } = useControl(input);
  const accent = useAccent();
  const own = useRef<TextInput>(null);
  const box = inputRef ?? own;
  return (
    <Pressable
      accessible={false}
      onPress={() => box.current?.focus()}
      // Its box can go while it is typed in, and says nothing as it does.
      {...useLook()("frame", { focus: closed ? undefined : picks.focus })}
    >
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        {...ui("label")}
      >
        {label}
      </Text>
      {chips}
      {closed ? null : (
        <TextInput
          {...input}
          ref={box}
          accessibilityLabel={inputLabel}
          onKeyPress={(event) => {
            if (event.nativeEvent.key === "Backspace" && !input.value) {
              onBackspaceEmpty();
            }
            input.onKeyPress?.(event);
          }}
          onSubmitEditing={onKeyboardButton(input.onSubmitEditing)}
          onFocus={onFocus}
          onBlur={onBlur}
          {...entryPaint(accent)}
          {...ui("query", { hand: "finger" })}
        />
      )}
    </Pressable>
  );
}

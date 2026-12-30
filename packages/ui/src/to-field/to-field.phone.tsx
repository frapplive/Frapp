import { scrollbar } from "@repo/theme/phone";
import { Children, useEffect, useRef, type RefObject } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
} from "react-native";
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
  const list = useRef<ScrollView>(null);
  const toTyping = () => list.current?.scrollToEnd({ animated: false });
  // Whoever is added pushes the box down a line, and typing is seen wherever
  // the lines were left. One taken out from among the first leaves them there.
  const picked = Children.count(chips);
  const had = useRef({ picked: 0, tall: 0 });
  useEffect(() => {
    if (picked >= had.current.picked) toTyping();
    had.current.picked = picked;
  }, [picked, input.value]);
  // Its box can go while it is typed in, and says nothing as it does.
  const frame = useLook()("frame", {
    focus: closed ? undefined : picks.focus,
  });
  return (
    <ScrollView
      {...frame}
      ref={list}
      style={[styles.frame, frame.style]}
      contentContainerStyle={styles.lines}
      // A line that wrapped is only there to scroll to once it is laid out.
      onContentSizeChange={(_width, tall) => {
        if (tall > had.current.tall) toTyping();
        had.current.tall = tall;
      }}
      alwaysBounceVertical={false}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      indicatorStyle={scrollbar.indicatorOnPhone}
    >
      <Pressable
        accessible={false}
        onPress={() => box.current?.focus()}
        {...ui("lines")}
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // As tall as its lines, which a list on its own never is.
  frame: { flexGrow: 0, flexShrink: 0 },
  lines: { flexGrow: 1 },
});

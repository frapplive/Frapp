import type { Ref } from "react";
import {
  StyleSheet,
  TextInput,
  type TextInputProps,
  type TextStyle,
} from "react-native";
import { useEntryPad } from "@repo/theme/phone";
import type { TypeRoleName } from "@repo/theme/tokens";
import { colorOf } from "../look/phone";
import { type PaperFieldProps, PENS, written } from "./paper-field.model";

/** `role` is the text its words are set in. */
export function PaperField({
  at,
  on = "end",
  role,
  breaks = false,
  value,
  onChange,
  label,
  ...rest
}: PaperFieldProps & {
  /** The look of the words it stands in place of. */
  at: { testID: string; style?: unknown };
  role: TypeRoleName;
  ref?: Ref<TextInput>;
} & Pick<
    TextInputProps,
    | "autoCapitalize"
    | "autoComplete"
    | "autoFocus"
    | "editable"
    | "keyboardType"
    | "maxLength"
    | "onBlur"
    | "onKeyPress"
    | "onSelectionChange"
    | "onSubmitEditing"
    | "placeholder"
    | "returnKeyType"
    | "submitBehavior"
  >) {
  const pad = useEntryPad(role);
  const ink = colorOf(PENS[on].ink);
  const quiet = colorOf(PENS[on].quiet);
  return (
    <TextInput
      multiline
      testID={at.testID}
      value={value}
      onChangeText={(typed) => onChange(written(typed, breaks))}
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={quiet}
      selectionColor={quiet}
      cursorColor={ink}
      keyboardAppearance="dark"
      returnKeyType={breaks ? "default" : "done"}
      submitBehavior={breaks ? "newline" : "blurAndSubmit"}
      {...rest}
      style={[at.style as TextStyle, styles.bare, pad]}
    />
  );
}

const styles = StyleSheet.create({
  // An Android field comes with room of its own.
  bare: { padding: 0 },
});

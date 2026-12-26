import {
  StyleSheet,
  TextInput,
  type TextInputProps,
  type TextStyle,
} from "react-native";
import { paper } from "@repo/theme/paper";
import { useEntryPad } from "@repo/theme/phone";
import type { TypeRoleName } from "@repo/theme/tokens";

/**
 * Typing on a sheet of paper, in the words' own place and dress (`at`): a new
 * event's name on its ticket, a step on its note. Long words wrap. `role` is
 * the text they are set in.
 */
export function PaperField({
  at,
  role,
  breaks = false,
  value,
  onChange,
  label,
  ...rest
}: {
  at: { testID: string; style?: unknown };
  role: TypeRoleName;
  /** Return starts a new line; else it closes the keyboard. */
  breaks?: boolean;
  value: string;
  onChange: (value: string) => void;
  label: string;
} & Pick<
  TextInputProps,
  | "autoFocus"
  | "maxLength"
  | "onBlur"
  | "onSubmitEditing"
  | "placeholder"
  | "returnKeyType"
  | "submitBehavior"
>) {
  const pad = useEntryPad(role);
  return (
    <TextInput
      multiline
      testID={at.testID}
      value={value}
      onChangeText={(typed) =>
        onChange(breaks ? typed : typed.replace(/\s*\n\s*/g, " "))
      }
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={paper.inkMuted}
      selectionColor={paper.inkMuted}
      cursorColor={paper.ink}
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

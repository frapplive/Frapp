import {
  StyleSheet,
  TextInput,
  type TextInputProps,
  type TextStyle,
} from "react-native";
import { paper } from "@repo/theme/paper";
import { color, useEntryPad } from "@repo/theme/phone";
import type { TypeRoleName } from "@repo/theme/tokens";

/**
 * Typing in the words' own place and dress (`at`): a new event's name on its
 * ticket, a step on its task, a decision on the page. Long words wrap. `role`
 * is the text they are set in.
 */
export function PaperField({
  at,
  on = "end",
  role,
  breaks = false,
  value,
  onChange,
  label,
  ...rest
}: {
  at: { testID: string; style?: unknown };
  /** An event's bright end, its dark rest, a task's card, or the page itself. */
  on?: keyof typeof PEN;
  role: TypeRoleName;
  /** Return starts a new line; else it closes the keyboard. */
  breaks?: boolean;
  value: string;
  onChange: (value: string) => void;
  label: string;
} & Pick<
  TextInputProps,
  | "autoCapitalize"
  | "autoComplete"
  | "autoFocus"
  | "editable"
  | "keyboardType"
  | "maxLength"
  | "onBlur"
  | "onSubmitEditing"
  | "placeholder"
  | "returnKeyType"
  | "submitBehavior"
>) {
  const pad = useEntryPad(role);
  const pen = PEN[on];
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
      placeholderTextColor={pen.quiet}
      selectionColor={pen.quiet}
      cursorColor={pen.ink}
      keyboardAppearance="dark"
      returnKeyType={breaks ? "default" : "done"}
      submitBehavior={breaks ? "newline" : "blurAndSubmit"}
      {...rest}
      style={[at.style as TextStyle, styles.bare, pad]}
    />
  );
}

/** The ink on each, and the quieter one of what isn't typed yet. */
const PEN = {
  end: { ink: paper.ink, quiet: paper.inkMuted },
  ticket: { ink: paper.inkLight, quiet: paper.inkLight },
  task: { ink: paper.inkLight, quiet: paper.inkLightMuted },
  page: { ink: color.text, quiet: color.textMuted },
} as const;

const styles = StyleSheet.create({
  // An Android field comes with room of its own.
  bare: { padding: 0 },
});

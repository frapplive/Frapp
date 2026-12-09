import { useState, type ReactNode } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { color, size, space, text } from "../theme";
import { TextArea, TextField } from "../ui/field";
import { useAccent } from "../ui/provider";
import { Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";

/**
 * The pieces New event and New task share on the phone (R15Calendar's
 * bottom row, cutover 3A9, #7008): "the same fields in the same order, as
 * rows", where "a row opens its own picker". Each row is its name on the
 * left and its value on the right with the arrow that says it opens, as
 * web's `PropertyRow` is its name and its control. What is wrong with a row
 * is said under its group (`ProblemLine`).
 */

/**
 * The borderless title a form opens on, with the cursor in it. A poll's
 * question wraps over lines; an event's or a task's name is one line, as
 * web's is, so Return closes the keyboard rather than writing a line break
 * into the name. `display` sets it large and light, as R15Calendar draws
 * New event's and New task's name on the phone.
 */
export function FormTitle({
  value,
  onChange,
  label,
  maxLength,
  multiline = false,
  display = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  maxLength: number;
  multiline?: boolean;
  display?: boolean;
}) {
  const accent = useAccent();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      maxLength={maxLength}
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={color.textFaint}
      selectionColor={accent.text}
      keyboardAppearance="dark"
      autoFocus
      multiline={multiline}
      returnKeyType={multiline ? "default" : "done"}
      style={[styles.title, display && styles.titleDisplay]}
    />
  );
}

/**
 * One row of a form: its name, its value, and the arrow, opening its own
 * picker or sheet. A value not set yet reads muted ("Add a place").
 */
export function ValueRow({
  title,
  value,
  placeholder,
  onOpen,
  accent = false,
}: {
  title: string;
  value: string | null;
  /** What it says while nothing is set. */
  placeholder?: string;
  onOpen: () => void;
  /** The value wears the chapter's colour: a repeat that is on. */
  accent?: boolean;
}) {
  const tint = useAccent();
  const shown = value || placeholder || "";
  return (
    <Row
      size="base"
      title={title}
      label={shown ? `${title}, ${shown}` : title}
      onOpen={onOpen}
      trailing={
        <>
          <Text
            numberOfLines={1}
            style={[
              styles.value,
              !value && styles.valueEmpty,
              accent && value ? { color: tint.text } : null,
            ]}
          >
            {shown}
          </Text>
          <Symbol name="open" size="small" tint={color.textFaint} />
        </>
      }
    />
  );
}

/** A row whose value is a switch: Required, All day, Might not happen. */
export function SwitchRow({
  title,
  checked,
  onChange,
}: {
  title: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Row
      size="base"
      title={title}
      trailing={
        <Switch label={title} checked={checked} onCheckedChange={onChange} />
      }
    />
  );
}

/** A row whose value is its own control (a day and a time), set in place. */
export function ControlRow({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return <Row size="base" title={title} trailing={children} />;
}

/** What is wrong with a row, under its group, while it stands. */
export function ProblemLine({ problem }: { problem: string | null }) {
  if (!problem) return null;
  return (
    <Text accessibilityRole="alert" style={styles.problem}>
      {problem}
    </Text>
  );
}

/**
 * A row whose value is typed (Where, Points, Details): the row opens a
 * sheet titled with its name, the field in it with the cursor there, and
 * Done closes it. What is typed is the form's at once, as a picker's pick
 * is.
 */
export function TypedRow({
  title,
  value,
  placeholder,
  onChange,
  maxLength,
  numeric = false,
  long = false,
}: {
  title: string;
  value: string;
  /** What the row says while it is blank, and the field's placeholder. */
  placeholder?: string;
  onChange: (value: string) => void;
  maxLength?: number;
  numeric?: boolean;
  /** Several lines: the details. */
  long?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const shown = long ? (value.trim().split("\n")[0] ?? "") : value.trim();
  return (
    <>
      <ValueRow
        title={title}
        value={shown || null}
        placeholder={placeholder}
        onOpen={() => setOpen(true)}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <View style={styles.sheet}>
          {long ? (
            <TextArea
              accessibilityLabel={title}
              placeholder={placeholder}
              value={value}
              maxLength={maxLength}
              autoFocus
              onChangeText={onChange}
            />
          ) : (
            <TextField
              accessibilityLabel={title}
              placeholder={placeholder}
              value={value}
              maxLength={maxLength}
              autoFocus
              keyboardType={numeric ? "number-pad" : "default"}
              returnKeyType="done"
              onSubmitEditing={() => setOpen(false)}
              onChangeText={onChange}
            />
          )}
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  title: {
    ...text("title", "semibold"),
    color: color.text,
    padding: 0,
  },
  titleDisplay: { ...text("displaySmall") },
  value: {
    flexShrink: 1,
    ...text("label"),
    color: color.textMuted,
  },
  valueEmpty: { color: color.textFaint },
  problem: {
    ...text("meta"),
    color: color.bad,
    paddingHorizontal: size.screenInset,
    marginTop: -space[2],
  },
  sheet: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
});

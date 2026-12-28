import { type ReactNode, type RefObject, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import {
  color,
  entryText,
  size,
  space,
  text,
  useEntryPad,
} from "@repo/theme/phone";
import { Popover, type Box, openBeside } from "@repo/ui/phone/popover";
import { PickOne, type PickerOption } from "@repo/ui/phone/picker";
import { useAccent } from "@repo/ui/phone/around";
import { Row } from "@repo/ui/phone/row";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * The rows every form on the phone is made of (New task, Edit task, Change
 * before creating, New event), and there are only two kinds (#7976):
 *
 * - A pick row (`PickRow`) is its name, its value and the ⌄ that says it
 *   opens. A tap opens the picker right under the row, in a bubble over the
 *   form, never a sheet (Paul, 2026-12-11 and 2026-12-14): people search,
 *   a day and a time, a short list, Repeats. Every change in it is the
 *   form's at once, and a tap outside puts it away.
 * - A type row (`TypeRow`) is typed right where it is: Points, Where,
 *   Details.
 *
 * Plus a switch row, and the line that says what is wrong under a group.
 * When a value is too long to sit beside its name, the name never gives
 * way (the "D" Paul saw for Due on 2026-12-14): the value moves under the
 * name (`fieldRowStacks`). Web's forms hold the same two kinds.
 */

/**
 * The borderless title a form opens on. A poll's question wraps over
 * lines; an event's or a task's name is one line, as web's is, so Return
 * closes the keyboard rather than writing a line break into the name.
 * `display` sets it large and light, as R15Calendar draws New event's and
 * New task's name on the phone. The cursor starts here only on a blank new
 * form (`autoFocus`): a form opened to change one thing opens on that thing.
 */
export function FormTitle({
  value,
  onChange,
  label,
  placeholder = label,
  maxLength,
  multiline = false,
  display = false,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  /** What it says while it is blank, when that isn't its name. */
  placeholder?: string;
  maxLength: number;
  multiline?: boolean;
  display?: boolean;
  autoFocus?: boolean;
}) {
  const accent = useAccent();
  const pad = useEntryPad(display ? "displaySmall" : "title");
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      maxLength={maxLength}
      accessibilityLabel={label}
      placeholder={placeholder}
      placeholderTextColor={color.textFaint}
      selectionColor={accent.text}
      keyboardAppearance="dark"
      autoFocus={autoFocus}
      multiline={multiline}
      returnKeyType={multiline ? "default" : "done"}
      style={[
        styles.title,
        multiline
          ? display
            ? styles.displayLines
            : styles.titleLines
          : display
            ? styles.displayLine
            : styles.titleLine,
        multiline && pad,
      ]}
    />
  );
}

/** The gap between a row's name and its value, and before the ⌄. */
const FIELD_ROW_GAP = space[3];
/** How wide the ⌄ stands. */
const FIELD_ROW_MARK = space[4];

/**
 * Whether a row's value goes under its name: when the value, at its own
 * width, would not fit beside the name and the ⌄. The name keeps its whole
 * width either way. `row` is the room inside the row's padding; nothing is
 * stacked before the row has been measured.
 */
export function fieldRowStacks(widths: {
  row: number;
  name: number;
  value: number;
}): boolean {
  if (widths.row <= 0 || widths.value <= 0) return false;
  return (
    widths.name +
      FIELD_ROW_GAP +
      widths.value +
      FIELD_ROW_GAP +
      FIELD_ROW_MARK >
    widths.row
  );
}

/**
 * Measures a row's room, its name and its value at their own width, and
 * says whether the value stacks under the name (`fieldRowStacks`).
 */
function useStacks(): {
  stacks: boolean;
  onRow: (event: LayoutChangeEvent) => void;
  onName: (event: LayoutChangeEvent) => void;
  onValue: (event: LayoutChangeEvent) => void;
} {
  const [widths, setWidths] = useState({ row: 0, name: 0, value: 0 });
  const take =
    (key: "row" | "name" | "value") => (event: LayoutChangeEvent) => {
      const width = Math.ceil(event.nativeEvent.layout.width);
      setWidths((before) =>
        before[key] === width ? before : { ...before, [key]: width },
      );
    };
  return {
    stacks: fieldRowStacks(widths),
    onRow: take("row"),
    onName: take("name"),
    onValue: take("value"),
  };
}

/**
 * A pick row (see the top of this file): its name, its value or what it
 * says while nothing is picked, and the ⌄. A tap opens `children` in a
 * bubble right under the row, as wide as the form. `children` may take the
 * bubble's close, for a list where a pick is the whole job.
 *
 * `startOpen` opens it as the form opens: the field a person tapped
 * somewhere else to get here (Paul, 2026-12-14: "if somebody goes to click
 * on Who, they want to edit Who, not edit the whole task").
 */
export function PickRow({
  title,
  value,
  placeholder,
  accent = false,
  startOpen = false,
  onClose,
  children,
}: {
  title: string;
  value: string | null;
  /** What it says while nothing is set: "Add", "Add a day". */
  placeholder?: string;
  /** The value wears the chapter's colour: a repeat that is on. */
  accent?: boolean;
  startOpen?: boolean;
  /** The bubble was put away. */
  onClose?: () => void;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const tint = useAccent();
  const anchor = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const [opened, setOpened] = useState(false);
  const { stacks, onRow, onName, onValue } = useStacks();
  const shown = value || placeholder || "";
  const open = () => {
    setOpened(true);
    openBeside(anchor.current, setAt);
  };
  // What is picked in the bubble can resize this row or one above it, so the
  // bubble goes where the row went rather than covering what it changes.
  const follow = () =>
    anchor.current?.measureInWindow?.((x, y, width, height) =>
      setAt((before) =>
        before && (before.y !== y || before.height !== height)
          ? { x, y, width, height }
          : before,
      ),
    );
  const close = () => {
    setAt(null);
    onClose?.();
  };
  const valueStyle = [
    styles.value,
    !value && styles.valueEmpty,
    accent && value ? { color: tint.text } : null,
  ];
  return (
    <View
      ref={anchor}
      collapsable={false}
      onLayout={() => {
        if (at) follow();
        else if (startOpen && !opened) open();
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shown ? `${title}, ${shown}` : title}
        accessibilityState={{ expanded: at !== null }}
        onPress={open}
        style={({ pressed }) => [
          styles.row,
          (pressed || at !== null) && styles.held,
        ]}
      >
        <View style={styles.line} onLayout={onRow}>
          <Text numberOfLines={1} style={styles.name} onLayout={onName}>
            {title}
          </Text>
          {stacks ? (
            <View style={styles.spacer} />
          ) : (
            <Text numberOfLines={1} style={[valueStyle, styles.valueBeside]}>
              {shown}
            </Text>
          )}
          <Symbol name="expand" size="small" tint={color.textFaint} />
        </View>
        {stacks ? (
          <Text numberOfLines={2} style={valueStyle}>
            {shown}
          </Text>
        ) : null}
        {/* The value at its own width, unseen, to tell when it stacks. */}
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.measure}
        >
          <Text numberOfLines={1} style={styles.value} onLayout={onValue}>
            {shown}
          </Text>
        </View>
      </Pressable>
      <Popover wide at={at} label={title} onClose={close}>
        {typeof children === "function" ? children(close) : children}
      </Popover>
    </View>
  );
}

/**
 * A pick row whose picker is a short list (Proof, From, Timing): the list
 * opens under the row and a pick closes it.
 */
export function ChoiceRow<T extends string>({
  title,
  value,
  options,
  onChange,
  placeholder,
  startOpen,
}: {
  title: string;
  value: T | null;
  options: readonly PickerOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  startOpen?: boolean;
}) {
  const picked = options.find((option) => option.value === value);
  return (
    <PickRow
      title={title}
      value={picked?.label ?? null}
      placeholder={placeholder}
      startOpen={startOpen}
    >
      {(close) => (
        <PickOne
          beside
          value={value}
          options={options}
          onChange={onChange}
          close={close}
        />
      )}
    </PickRow>
  );
}

/**
 * A type row (see the top of this file): typed where it is, never in a
 * sheet. A short value (Points, Where) is typed at the row's end; a long
 * one (Details) under its name, growing as it is written.
 */
export function TypeRow({
  title,
  value,
  placeholder,
  onChange,
  maxLength,
  numeric = false,
  keyboardType = numeric ? "number-pad" : "default",
  long = false,
  autoFocus = false,
  names = false,
  fieldRef,
  onNext,
  autoComplete,
  onBlur,
}: {
  title: string;
  value: string;
  /** What the field says while it is blank. */
  placeholder?: string;
  onChange: (value: string) => void;
  maxLength?: number;
  numeric?: boolean;
  /** The keyboard, where neither words nor digits is right: a phone's. */
  keyboardType?: TextInputProps["keyboardType"];
  autoComplete?: TextInputProps["autoComplete"];
  /** Leaving it: a phone number is written out. */
  onBlur?: () => void;
  /** Several lines: the details. */
  long?: boolean;
  autoFocus?: boolean;
  /** A name is typed: each word starts with a capital. */
  names?: boolean;
  /** The field, for a form whose rows hand the cursor down (`onNext`). */
  fieldRef?: RefObject<TextInput | null>;
  /** The keyboard's key reads Next and moves on, instead of closing it. */
  onNext?: () => void;
}) {
  const accent = useAccent();
  const own = useRef<TextInput>(null);
  const field = fieldRef ?? own;
  const pad = useEntryPad("label");
  return (
    <Pressable
      accessible={false}
      onPress={() => field.current?.focus()}
      style={[styles.row, long && styles.rowLong]}
    >
      <View style={long ? undefined : styles.line}>
        <Text numberOfLines={1} style={styles.name}>
          {title}
        </Text>
        <TextInput
          ref={field}
          value={value}
          onChangeText={onChange}
          maxLength={maxLength}
          accessibilityLabel={title}
          placeholder={placeholder}
          placeholderTextColor={color.textFaint}
          selectionColor={accent.text}
          keyboardAppearance="dark"
          keyboardType={keyboardType}
          autoComplete={autoComplete}
          onBlur={onBlur}
          returnKeyType={long ? "default" : onNext ? "next" : "done"}
          submitBehavior={onNext && !long ? "submit" : undefined}
          onSubmitEditing={onNext}
          autoCapitalize={names ? "words" : undefined}
          multiline={long}
          autoFocus={autoFocus}
          style={long ? [styles.typedLong, pad] : styles.typed}
        />
      </View>
    </Pressable>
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
        <Switch
          track="form-rows: title"
          label={title}
          checked={checked}
          onCheckedChange={onChange}
        />
      }
    />
  );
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

const styles = StyleSheet.create({
  // A title is typed on one line or several, in the row's type or the
  // page's: one line takes `entryText`, several `text` and `useEntryPad`.
  title: { color: color.text, paddingHorizontal: 0 },
  titleLine: { paddingVertical: 0, ...entryText("title", "semibold") },
  titleLines: { paddingVertical: 0, ...text("title", "semibold") },
  displayLine: { paddingVertical: 0, ...entryText("displaySmall") },
  displayLines: { paddingVertical: 0, ...text("displaySmall") },
  row: {
    minHeight: size.row,
    justifyContent: "center",
    gap: space[0.5],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[1.5],
    overflow: "hidden",
  },
  rowLong: { justifyContent: "flex-start", paddingVertical: space[3] },
  held: { backgroundColor: color.fillHover },
  line: { flexDirection: "row", alignItems: "center", gap: FIELD_ROW_GAP },
  // The name keeps its whole width: a long value gives way, never it.
  name: { flexShrink: 0, ...text("bodyLarge", "semibold"), color: color.text },
  spacer: { flex: 1 },
  value: { ...text("label"), color: color.textMuted },
  valueBeside: { flex: 1, textAlign: "right" },
  valueEmpty: { color: color.textFaint },
  // Unseen and unconstrained by the row's other parts, so it reports the
  // value's own width; a value wider than the whole row stops at it, which
  // stacks it all the same.
  measure: {
    position: "absolute",
    left: 0,
    top: 0,
    flexDirection: "row",
    opacity: 0,
  },
  typed: {
    flex: 1,
    ...entryText("label"),
    color: color.text,
    textAlign: "right",
    padding: 0,
  },
  typedLong: {
    ...text("label"),
    color: color.text,
    padding: 0,
    marginTop: space[1],
    minHeight: space[12],
    textAlignVertical: "top",
  },
  problem: {
    ...text("meta"),
    color: color.bad,
    paddingHorizontal: size.screenInset,
    marginTop: -space[2],
  },
});

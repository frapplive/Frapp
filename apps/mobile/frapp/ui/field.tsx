import {
  createContext,
  type ReactNode,
  type Ref,
  useContext,
  useId,
  useState,
} from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { CONTROL_WORDS } from "@repo/validation";
import {
  color,
  entryText,
  opacity,
  radius,
  size,
  space,
  text,
  useEntryPad,
} from "@repo/theme/phone";
import { phoneMoveTimer } from "./content-ready";
import type { ControlSize } from "./control-size";
import { useOnHouse } from "./on-house";
import { SEARCH_FLOOR_ON_WASH } from "./on-wash";
import { useAccent } from "./provider";
import { useSays } from "./says";
import { Symbol } from "./symbol";
import { touchReach } from "./touch";

/**
 * The search line's clear button is drawn 28 across. A touch answers across
 * 44 and no further, so a press on what is typed stays in the text.
 */
const CLEAR = space[7];
const CLEAR_REACH = touchReach(CLEAR, { width: CLEAR });

type FieldControl = {
  /** Ties the control to its label for a screen reader (Android). */
  labelId: string;
  label: string;
  /** What is wrong, while it stands: a screen reader hears it with the label. */
  error: string | null;
  invalid: boolean;
};

const FieldContext = createContext<FieldControl | null>(null);

/** What the `Field` around a control says about it, or `null` outside one. */
export function useFieldControl(): FieldControl | null {
  return useContext(FieldContext);
}

/**
 * Gives a control its label and its error. The label sits above the
 * control, small and muted, as the boards draw a form (R9bPhones,
 * "Editing"). The error is one line under it in the destructive tone.
 *
 * Pass `error` only once the member has left the field or pressed the
 * form's commit: an error never shows while they are still typing.
 *
 * A screen reader hears an error once, as it appears or changes its words
 * (`useSays`), and again when it lands on the control (`useControl`).
 */
export function Field({
  label,
  labelHidden = false,
  error,
  wrong = null,
  children,
}: {
  label: string;
  /**
   * The screen's title already asks for this one field ("What's your
   * email?"): the label isn't drawn, and a screen reader still hears it.
   */
  labelHidden?: boolean;
  error?: string | null;
  /**
   * What is wrong with it, said in the label's place: over the house, where a
   * line under the field would crowd the button or push it off the keyboard.
   */
  wrong?: string | null;
  children: ReactNode;
}) {
  const labelId = useId();
  const onHouse = useOnHouse();
  const standing = error || null;
  const carried = standing ?? wrong;
  useSays(carried);
  return (
    <FieldContext
      value={{ labelId, label, error: carried, invalid: carried !== null }}
    >
      <View style={styles.field}>
        {labelHidden ? null : (
          <Text
            nativeID={labelId}
            style={[
              styles.fieldLabel,
              onHouse && styles.fieldLabelOnHouse,
              wrong !== null && styles.fieldLabelWrong,
            ]}
          >
            {wrong ?? label}
          </Text>
        )}
        {children}
        {standing ? <Text style={styles.fieldError}>{standing}</Text> : null}
      </View>
    </FieldContext>
  );
}

/** A field is `large` (44), or `small` (32) inside a row. */
export type FieldSize = ControlSize;

export type TextFieldProps = Omit<
  TextInputProps,
  "style" | "editable" | "multiline" | "placeholderTextColor"
> & {
  /** `large` is 44 tall; `small` is 32, inside a row. */
  size?: FieldSize;
  disabled?: boolean;
};

/**
 * What the system draws in and around a field, set once for every text
 * control (#6721): a dark keyboard on iPhone (`keyboardAppearance` is
 * iOS-only; Android's keyboard follows its own theme, and the new tree adds no
 * accessory bar above it), the caret and the selection handles in
 * the chapter's colour, as web's caret is, and the placeholder. iOS takes one
 * tint for the caret and the handles and lightens it for the highlight.
 * Android paints the highlight in `selectionColor` as given, behind the
 * words, so there it is the chapter's tint (white words stay legible on it)
 * and the caret and the handles take the colour.
 */
export function entryPaint(accent: ReturnType<typeof useAccent>) {
  return {
    keyboardAppearance: "dark",
    placeholderTextColor: color.textFaint,
    ...(Platform.OS === "android"
      ? {
          selectionColor: accent.subtleBg,
          cursorColor: accent.text,
          selectionHandleColor: accent.text,
        }
      : { selectionColor: accent.text }),
  } as const satisfies Partial<TextInputProps>;
}

/**
 * The three things every text control shares: the focus edge in the
 * chapter's colour, the error edge from its `Field`, and its name for a
 * screen reader. While an error stands the name carries it ("Major, Add your
 * major"): iOS has no way to tie a description to a control, and a hint can
 * be turned off in VoiceOver. A name the screen passes itself replaces the
 * label's, and still carries the error. `NumberField` (`./number-field`)
 * takes them from here too.
 */
export function useControl(
  props: Pick<TextInputProps, "onFocus" | "onBlur" | "accessibilityLabel">,
) {
  const accent = useAccent();
  const field = useFieldControl();
  const onHouse = useOnHouse();
  const [focused, setFocused] = useState(false);
  const name = props.accessibilityLabel ?? field?.label;
  return {
    accent,
    label: field?.error && name ? `${name}, ${field.error}` : name,
    labelId: field?.labelId,
    edge: field?.invalid
      ? onHouse
        ? styles.invalidOnHouse
        : styles.invalid
      : focused
        ? { borderColor: accent.text }
        : null,
    onFocus: (event: Parameters<NonNullable<TextInputProps["onFocus"]>>[0]) => {
      setFocused(true);
      props.onFocus?.(event);
    },
    onBlur: (event: Parameters<NonNullable<TextInputProps["onBlur"]>>[0]) => {
      setFocused(false);
      props.onBlur?.(event);
    },
  };
}

/**
 * What the keyboard's own button does. It can open a screen and is no touch, so
 * the wait for that screen begins here.
 */
export const onKeyboardButton = (then: TextInputProps["onSubmitEditing"]) =>
  then &&
  ((event: Parameters<typeof then>[0]) => {
    phoneMoveTimer.press();
    then(event);
  });

/**
 * One line of text. States: rest, focus, filled, error (from its `Field`),
 * disabled. `ref` reaches the field, for a page that focuses it again or a
 * form that moves on to the next one (sign-in's Next to Password).
 */
export function TextField({
  size: step = "large",
  disabled = false,
  ...props
}: TextFieldProps & { ref?: Ref<TextInput> }) {
  const control = useControl(props);
  const onHouse = useOnHouse();
  return (
    <TextInput
      accessibilityLabelledBy={control.labelId}
      {...props}
      accessibilityLabel={control.label}
      editable={!disabled}
      {...entryPaint(control.accent)}
      onFocus={control.onFocus}
      onBlur={control.onBlur}
      onSubmitEditing={onKeyboardButton(props.onSubmitEditing)}
      style={[
        styles.input,
        onHouse && styles.onHouse,
        styles.line,
        step === "small" && styles.lineSmall,
        control.edge,
        disabled && styles.disabled,
      ]}
    />
  );
}

/**
 * Several lines: it starts at four lines' height and grows with what is
 * typed. Over the house, where there is room for little else, it starts at two
 * and scrolls past about three. `ref` reaches the field, for a list that
 * writes into it (an `@` pick).
 */
export function TextArea({
  disabled = false,
  ...props
}: Omit<TextFieldProps, "size"> & { ref?: Ref<TextInput> }) {
  const control = useControl(props);
  const onHouse = useOnHouse();
  const pad = useEntryPad("body", space[3]);
  return (
    <TextInput
      accessibilityLabelledBy={control.labelId}
      {...props}
      accessibilityLabel={control.label}
      multiline
      textAlignVertical="top"
      editable={!disabled}
      {...entryPaint(control.accent)}
      onFocus={control.onFocus}
      onBlur={control.onBlur}
      style={[
        styles.input,
        styles.area,
        onHouse && styles.onHouse,
        onHouse && styles.areaOnHouse,
        pad,
        control.edge,
        disabled && styles.disabled,
      ]}
    />
  );
}

/**
 * Search: a pill with the search symbol, and an X once it holds text
 * (the boards' `.srch`; R3Phones, "Find a name").
 */
export function SearchField({
  value,
  onChange,
  placeholder = CONTROL_WORDS.search,
  label,
  size: step = "large",
  autoFocus = false,
  disabled = false,
  onWash = false,
  onFocusChange,
}: {
  value: string;
  onChange: (value: string) => void;
  /**
   * Told when the field takes or loses focus: Messages pauses its swipe
   * while the member drags inside the field (#7161).
   */
  onFocusChange?: (focused: boolean) => void;
  /**
   * The field sits straight on the wash (a search screen's header), so it
   * stands on a solid `pane` floor: there its placeholder and symbol
   * measured 3.1:1 (#6679). On a pane or a sheet it keeps its plain light,
   * which already reads.
   */
  onWash?: boolean;
  /** What it searches: "Find a name". */
  placeholder?: string;
  /** Its name for a screen reader, when the placeholder isn't it. */
  label?: string;
  size?: FieldSize;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const accent = useAccent();
  const onHouse = useOnHouse();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.search,
        onHouse && styles.onHouse,
        onWash && styles.searchOnWash,
        step === "small" && styles.searchSmall,
        focused && { borderColor: accent.text },
        disabled && styles.disabled,
      ]}
    >
      {onWash ? (
        // The field's light, over its floor.
        <View pointerEvents="none" style={styles.searchFill} />
      ) : null}
      <Symbol name="search" tint={color.textFaint} />
      <TextInput
        accessibilityLabel={label ?? placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        {...entryPaint(accent)}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        editable={!disabled}
        onFocus={() => {
          setFocused(true);
          onFocusChange?.(true);
        }}
        onBlur={() => {
          setFocused(false);
          onFocusChange?.(false);
        }}
        style={[styles.searchInput, step === "small" && styles.searchSmallText]}
      />
      {value === "" ? null : (
        <ClearButton
          label={CONTROL_WORDS.clearSearch}
          onPress={() => onChange("")}
        />
      )}
    </View>
  );
}

/** Empties a one-line field, from its own trailing end. */
export function ClearButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={CLEAR_REACH}
      onPress={onPress}
      style={({ pressed }) => [styles.clear, pressed && styles.clearHeld]}
    >
      <Symbol name="close" size="small" tint={color.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: space[1.5] },
  // `meta`, muted, as the boards' `.pfl` and web draw it (#6681).
  fieldLabel: { ...text("meta"), color: color.textMuted },
  // Over the picture, where muted words would be lost.
  fieldLabelOnHouse: { color: color.text },
  fieldLabelWrong: { color: color.bad },
  fieldError: { ...text("meta"), color: color.bad },
  // What one line and several share: the edge, the fill and the ink.
  input: {
    paddingHorizontal: size.controlInset,
    // Round, as the buttons beside it are (#7947), in their one fill with
    // no outline at rest (#8315): focus and an error draw the edge.
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: color.clear,
    backgroundColor: color.fillControl,
    color: color.text,
  },
  onHouse: {
    borderColor: color.controlEdge,
    backgroundColor: color.onHouseField,
  },
  // One line, centred in the control's height (`entryText`).
  line: {
    height: size.controlLarge,
    paddingVertical: 0,
    ...entryText("body"),
  },
  lineSmall: { height: size.controlSmall, ...entryText("label") },
  area: {
    minHeight: size.fieldArea,
    ...text("body"),
    // Several lines are a box, not a stretched capsule.
    borderRadius: radius.control,
  },
  areaOnHouse: {
    minHeight: size.fieldMessage,
    maxHeight: size.fieldArea,
    borderRadius: radius.fieldGrows,
  },
  // The softer edge, as on web: the red line under the field carries the
  // alarm (#6681).
  invalid: { borderColor: color.badEdge },
  // Over the picture a faint edge reads as a field that is switched off.
  invalidOnHouse: { borderColor: color.bad },
  disabled: { opacity: opacity.disabled },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    height: size.controlLarge,
    paddingLeft: size.controlInset,
    paddingRight: space[2],
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: color.clear,
    backgroundColor: color.fillControl,
  },
  searchOnWash: { backgroundColor: SEARCH_FLOOR_ON_WASH, overflow: "hidden" },
  searchFill: {
    ...StyleSheet.absoluteFill,
    backgroundColor: color.fillControl,
  },
  searchSmall: { height: size.controlSmall },
  searchInput: {
    flex: 1,
    height: "100%",
    paddingVertical: 0,
    ...entryText("body"),
    color: color.text,
  },
  searchSmallText: { ...entryText("label") },
  clear: {
    width: CLEAR,
    height: CLEAR,
    borderRadius: radius.button,
    alignItems: "center",
    justifyContent: "center",
  },
  clearHeld: { backgroundColor: color.fillActive },
});

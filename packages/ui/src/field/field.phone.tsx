import { useId, type ReactNode, type Ref } from "react";
import {
  Pressable,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { size, space, useEntryPad } from "@repo/theme/phone";
import { CONTROL_WORDS } from "@repo/validation";
import { useAccent } from "../around/around.phone";
import type { PhoneControlSize } from "../control-size/control-size";
import { entryPaint, onKeyboardButton } from "../entry-paint/entry-paint.phone";
import {
  FieldControlProvider,
  useControl,
  useFieldControl,
} from "../field-control/field-control.phone";
import { filledPicks } from "../field-control/filled";
import { chapterLook, colorsOf, phoneLook } from "../look/phone";
import { useSays } from "../says/says.phone";
import { useOnHouse } from "../stands-on/stands-on.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { fieldLook } from "./field.look";
import {
  type FieldProps,
  type SearchFieldProps,
  sizePick,
} from "./field.model";

const ui = phoneLook(fieldLook);
/** A field's edge takes the chapter's color while it is typed in. */
const useLook = chapterLook(fieldLook);

/**
 * The clear button is drawn 28 across. A touch answers across 44 and no
 * further, so a press on what is typed stays in the text.
 */
const CLEAR_REACH = touchReach(space[7], { width: space[7] });

/** A small field is drawn 32. */
const LINE_REACH = {
  small: touchReach(size.controlSmall),
  large: undefined,
} as const satisfies Record<PhoneControlSize, unknown>;

/**
 * A screen reader hears an error once, as it appears or changes its words
 * (`useSays`), and again when it lands on the control (`useControl`).
 */
export function Field({
  label,
  labelHidden = false,
  error,
  wrong,
  children,
}: FieldProps & {
  /** One control. */
  children: ReactNode;
}) {
  const labelId = useId();
  const onHouse = useOnHouse();
  const carried = error || wrong || null;
  useSays(carried);
  return (
    <FieldControlProvider
      value={{ labelId, label, error: carried, invalid: carried !== null }}
    >
      <View {...ui("frame")}>
        {labelHidden && !wrong ? null : (
          <Text
            nativeID={labelId}
            {...ui("label", filledPicks(onHouse, Boolean(wrong)))}
          >
            {wrong || label}
          </Text>
        )}
        {children}
        {error ? <Text {...ui("error")}>{error}</Text> : null}
      </View>
    </FieldControlProvider>
  );
}

export type TextFieldProps = Omit<
  TextInputProps,
  "style" | "editable" | "multiline" | "placeholderTextColor"
> & {
  size?: PhoneControlSize;
  disabled?: boolean;
};

/**
 * One line of text. `ref` reaches the field, for a page that focuses it again
 * or a form that moves on to the next one (sign-in's Next to Password).
 */
export function TextField({
  size: step = "large",
  disabled = false,
  ...props
}: TextFieldProps & { ref?: Ref<TextInput> }) {
  const control = useControl(props);
  const drawn = useLook()("line", {
    ...control.picks,
    size: sizePick(step),
    off: disabled ? "disabled" : undefined,
  });
  return (
    <TextInput
      testID={drawn.testID}
      hitSlop={LINE_REACH[step]}
      {...props}
      {...control.said}
      editable={!disabled}
      {...entryPaint(useAccent())}
      onFocus={control.onFocus}
      onBlur={control.onBlur}
      onSubmitEditing={onKeyboardButton(props.onSubmitEditing)}
      style={drawn.style}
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
  const pad = useEntryPad(control.picks.on ? "bodyLarge" : "body", space[2.5]);
  const drawn = useLook()("area", {
    ...control.picks,
    off: disabled ? "disabled" : undefined,
  });
  return (
    <TextInput
      testID={drawn.testID}
      {...props}
      {...control.said}
      multiline
      textAlignVertical="top"
      editable={!disabled}
      {...entryPaint(useAccent())}
      onFocus={control.onFocus}
      onBlur={control.onBlur}
      style={[drawn.style, pad]}
    />
  );
}

/** A search: a pill with the search symbol, and an X once it holds text. */
export function SearchField({
  value,
  onChange,
  placeholder = CONTROL_WORDS.search,
  label,
  autoFocus = false,
  disabled = false,
}: SearchFieldProps) {
  const field = useFieldControl();
  const { picks, said, onFocus, onBlur } = useControl({
    accessibilityLabel: label ?? (field ? undefined : placeholder),
  });
  const look = useLook();
  const frame = look("search", {
    ...picks,
    holds: value ? "words" : undefined,
    off: disabled ? "disabled" : undefined,
  });
  return (
    <View {...frame}>
      <Symbol name="search" tint={colorsOf(frame).color} />
      <TextInput
        {...said}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        {...entryPaint(useAccent())}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        editable={!disabled}
        onFocus={onFocus}
        onBlur={onBlur}
        {...ui("query", { on: picks.on })}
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
  const { testID } = ui("clear");
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={CLEAR_REACH}
      onPress={onPress}
      style={({ pressed }) =>
        ui("clear", { press: pressed ? "control" : undefined }).style
      }
    >
      <Symbol name="close" size="small" tint={colorsOf(ui("clear")).color} />
    </Pressable>
  );
}

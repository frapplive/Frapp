import { StyleSheet, Text, TextInput, View } from "react-native";
import { size } from "@repo/theme/phone";
import { useAccent } from "../around/around.phone";
import { entryPaint } from "../entry-paint/entry-paint.phone";
import { useControl } from "../field-control/field-control.phone";
import { chapterLook, phoneLook } from "../look/phone";
import { touchReach } from "../touch/touch.phone";
import { numberFieldLook } from "./number-field.look";
import {
  kept,
  longestOf,
  nameWith,
  type NumberFieldProps,
} from "./number-field.model";

const ui = phoneLook(numberFieldLook);
const useLook = chapterLook(numberFieldLook);

/** Drawn 32; a touch answers across 44. */
const BOX_REACH = touchReach(size.controlSmall);

/**
 * It takes the number pad, or with `typed` the one with a point. Done is the
 * caller's commit too, or in a form the form's own (`onSubmit`), as a text
 * field's is.
 */
export function NumberField({
  error = null,
  onSubmit,
  ...props
}: NumberFieldProps & {
  /**
   * What is wrong, outside a `Field` (a row's own error line): the box's
   * name carries it while it stands, as a field's does, since iOS can't tie
   * a description to a control.
   */
  error?: string | null;
  /** Done alone: a form's own commit ("Save" on the keyboard). */
  onSubmit?: () => void;
}) {
  const { value, onChange, unit, typed, placeholder, onCommit } = props;
  const { disabled = false, invalid = false } = props;
  const name = nameWith(props);
  const control = useControl({
    accessibilityLabel: error && name ? `${name}, ${error}` : name,
    invalid,
    onBlur: () => onCommit?.(),
  });
  const box = useLook()("box", {
    ...control.picks,
    off: disabled ? "disabled" : undefined,
  });
  return (
    <View {...ui("frame")}>
      <TextInput
        testID={box.testID}
        {...control.said}
        keyboardType={typed ? "decimal-pad" : "number-pad"}
        returnKeyType="done"
        maxLength={longestOf(props)}
        value={value}
        placeholder={placeholder}
        editable={!disabled}
        hitSlop={BOX_REACH}
        {...entryPaint(useAccent())}
        onChangeText={(text) => {
          const next = kept(text, props);
          if (next !== null) onChange(next);
        }}
        onFocus={control.onFocus}
        onBlur={control.onBlur}
        onSubmitEditing={() => (onSubmit ?? onCommit)?.()}
        style={[box.style, styles.figures]}
      />
      {unit ? (
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          {...ui("unit")}
        >
          {unit}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { fontVariant: ["tabular-nums"] },
});

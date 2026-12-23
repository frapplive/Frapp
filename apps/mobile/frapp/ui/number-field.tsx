import { StyleSheet, Text, TextInput, View } from "react-native";
import {
  color,
  entryText,
  opacity,
  radius,
  size,
  space,
  text,
} from "../theme";
import { entryPaint, useControl } from "./field";
import { touchReach } from "./touch";

/**
 * A whole number typed in place, at the end of its row (#7573), as web's
 * `NumberField` (`apps/web/frapp/ui/number-field.tsx`): a small
 * right-aligned box at a picker pill's height with its unit after it
 * ("days"), instead of a full-width field stacked under a label.
 *
 * It takes digits only, up to `max`'s length, on the number pad (`typed` is
 * for an amount that isn't whole). Leaving it
 * (or the keyboard's Done, where there is one) is the caller's commit; in a
 * form, Done is the form's own (`onSubmit`), as a text field's is.
 * Inside a `Field` it takes the field's label and error; in a row, `label`
 * names it, with its unit.
 */
export function NumberField({
  value,
  onChange,
  label,
  unit,
  max,
  typed,
  placeholder,
  disabled = false,
  invalid = false,
  size: step = "small",
  error = null,
  onCommit,
  onSubmit,
}: {
  /** Digits, or "" for none. */
  value: string;
  /** Called with digits only, never past `max`'s length. */
  onChange: (next: string) => void;
  /** What it is, for a screen reader, outside a `Field`. */
  label?: string;
  /** After the box: "days". */
  unit?: string;
  max?: number;
  /**
   * What the box keeps of what was typed, for an amount that isn't a whole
   * number (study hours' "1.5", #8758): it then takes a decimal point too.
   */
  typed?: (text: string) => string;
  /** What a blank box means: "No limit". */
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** `small` (32) beside a row's title, `chip` (26) in a dense row. */
  size?: "small" | "chip";
  /**
   * What is wrong, outside a `Field` (a row's own error line): the box's
   * name carries it while it stands, as a field's does, since iOS can't tie
   * a description to a control.
   */
  error?: string | null;
  /** Leaving it, or Done. */
  onCommit?: () => void;
  /** Done alone: a form's own commit ("Save" on the keyboard). */
  onSubmit?: () => void;
}) {
  const unitName = label && unit ? `${label} (${unit})` : label;
  const named = error && unitName ? `${unitName}, ${error}` : unitName;
  const control = useControl({
    accessibilityLabel: named,
    onBlur: () => onCommit?.(),
  });
  const longest = max === undefined ? undefined : String(max).length;
  const height = step === "chip" ? size.chip : size.controlSmall;
  return (
    <View style={styles.line}>
      <TextInput
        accessibilityLabelledBy={control.labelId}
        accessibilityLabel={control.label}
        keyboardType={typed ? "decimal-pad" : "number-pad"}
        returnKeyType="done"
        maxLength={longest}
        value={value}
        placeholder={placeholder}
        editable={!disabled}
        hitSlop={touchReach(height)}
        {...entryPaint(control.accent)}
        onChangeText={(next) => {
          if (typed) {
            onChange(typed(next));
            return;
          }
          if (!/^\d*$/.test(next)) return;
          if (longest !== undefined && next.length > longest) return;
          onChange(next);
        }}
        onFocus={control.onFocus}
        onBlur={control.onBlur}
        onSubmitEditing={() => (onSubmit ?? onCommit)?.()}
        style={[
          styles.box,
          step === "chip" && styles.boxChip,
          control.edge,
          invalid && styles.invalid,
          disabled && styles.disabled,
        ]}
      />
      {unit ? (
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.unit}
        >
          {unit}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
  box: {
    width: size.numberField,
    height: size.controlSmall,
    paddingHorizontal: space[2.5],
    paddingVertical: 0,
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: color.fieldEdge,
    backgroundColor: color.fillField,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
    ...entryText("label"),
    color: color.text,
  },
  boxChip: { height: size.chip, ...entryText("meta") },
  invalid: { borderColor: color.badEdge },
  disabled: { opacity: opacity.disabled },
  unit: { ...text("label"), color: color.textMuted },
});

import { opacity, size, space } from "@repo/theme/phone";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PhoneControlSize } from "../control-size/control-size";
import { useFieldControl } from "../field-control/field-control.phone";
import { chapterLook, colorsOf } from "../look/phone";
import { BAR_WORD_LEAST, useOnPlate } from "../stands-on/stands-on.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { pickerPillLook } from "./picker-pill.look";
import { pickerPillOf, type PickerPillSaid } from "./picker-pill.model";

const useLook = chapterLook(pickerPillLook);

/** `large` (44) standing on its own, `small` (32) inside a row. */
export type PickerSize = PhoneControlSize;

/** A small pill answers a touch across 44; a large one is 44 already. */
const SMALL_REACH = touchReach(size.controlSmall, { sideways: space[1.5] });

/**
 * The pill every picker shows its value on, whatever it picks. Inside a
 * `Field` it takes the field's label and its error, as a text field does: a
 * screen reader hears "Ends, Friday, December 11, Pick a date after the
 * start".
 */
export function PickerPill({
  size: step = "large",
  held = false,
  onPress,
  ...said
}: PickerPillSaid & {
  size?: PickerSize;
  /** What it opens is open. */
  held?: boolean;
  onPress: () => void;
}) {
  const ui = useLook();
  const field = useFieldControl();
  const plate = useOnPlate();
  const { words, name, pill, inside, live } = pickerPillOf(
    { ...said, label: said.label ?? field?.label },
    { plate, size: step, invalid: field?.invalid },
  );
  const at = (pressed: boolean) =>
    ui("pill", {
      ...pill,
      press: pressed ? live.press : undefined,
      open: held ? live.open : undefined,
    });
  const value = ui("words", inside);
  const chevron = ui("chevron", inside);
  const disabled = said.disabled ?? false;
  return (
    <Pressable
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={field?.error ? `${name}, ${field.error}` : name}
      accessibilityState={{ expanded: held, disabled }}
      disabled={disabled}
      hitSlop={step === "small" ? SMALL_REACH : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        at(pressed).style,
        styles.stands,
        disabled && styles.off,
      ]}
    >
      {said.lead}
      <Text
        {...value}
        numberOfLines={1}
        // A date keeps its day on a narrow phone.
        adjustsFontSizeToFit
        minimumFontScale={BAR_WORD_LEAST}
        style={[value.style, { color: colorsOf(at(false)).color }]}
      >
        {words}
      </Text>
      <View {...chevron}>
        <Symbol name="expand" size="small" tint={colorsOf(chevron).color} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // As wide as its words, in a column as in a row.
  stands: { alignSelf: "flex-start" },
  off: { opacity: opacity.disabled },
});

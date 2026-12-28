import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { type ComponentProps, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, View } from "react-native";
import { useAccent } from "../around/around.phone";
import { useFieldControl } from "../field-control/field-control.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { PickerPill } from "../picker-pill/picker-pill.phone";
import { type Box, openBeside, Popover } from "../popover/popover.phone";

/**
 * A pill that opens the phone's own calendar or its own clock, which is the one
 * a thumb already knows: on an iPhone in a bubble right beside the pill, never
 * a sheet; on Android as the system's dialog.
 */
export function SystemPicker({
  mode,
  value,
  at,
  read,
  onChange,
  minimumDate,
  maximumDate,
  label,
  ...pill
}: Omit<ComponentProps<typeof PickerPill>, "onPress" | "held"> & {
  mode: "date" | "time";
  value: string | null;
  /** Where it opens. */
  at: Date;
  /** What was picked, as `value` writes it. */
  read: (picked: Date) => string;
  onChange: (value: string) => void;
  minimumDate?: Date;
  maximumDate?: Date;
}) {
  const accent = useAccent();
  // Inside a `Field`, its label names the pill and the bubble, and its error
  // marks the pill and is read with it (`PickerPill`).
  const field = useFieldControl();
  const name = label ?? field?.label;
  const anchor = useRef<View>(null);
  const [beside, setBeside] = useState<Box | null>(null);
  const android = Platform.OS === "android";
  const onValueChange = (_event: unknown, picked: Date) => {
    const next = read(picked);
    if (next === value) return;
    // An iPhone's wheels tick by themselves.
    if (mode === "date" || android) selectionHaptic();
    onChange(next);
  };
  const open = () => {
    if (!android) {
      openBeside(anchor.current, setBeside);
      return;
    }
    Keyboard.dismiss();
    DateTimePickerAndroid.open({
      value: at,
      mode,
      minimumDate,
      maximumDate,
      onValueChange,
    });
  };
  return (
    <>
      <View ref={anchor} collapsable={false} style={styles.anchor}>
        <PickerPill
          {...pill}
          label={name}
          held={beside !== null}
          onPress={open}
        />
      </View>
      {/* Only a tap outside puts it away: the calendar reports a change when
          its month alone is turned, and the wheels pass many values on the way
          to one. */}
      <Popover at={beside} label={name} onClose={() => setBeside(null)}>
        <DateTimePicker
          value={at}
          mode={mode}
          display={mode === "date" ? "inline" : "spinner"}
          themeVariant="dark"
          accentColor={mode === "date" ? accent.text : undefined}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onValueChange={onValueChange}
        />
      </Popover>
    </>
  );
}

const styles = StyleSheet.create({
  // The pill keeps its own width, within what holds it; the view only gives
  // the bubble a place.
  anchor: { alignSelf: "flex-start", maxWidth: "100%" },
});

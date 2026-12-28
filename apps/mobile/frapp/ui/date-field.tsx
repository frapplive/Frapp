import { useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, View } from "react-native";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import {
  formatDueTimeLabel,
  formatWeekdayDay,
  localClock,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { Popover, type Box, openBeside } from "@repo/ui/phone/popover";
import { useFieldControl } from "@repo/ui/phone/field-control";
import { PickerPill } from "@repo/ui/phone/picker-pill";
import { type PickerSize } from "@repo/ui/phone/picker";
import { useAccent } from "@repo/ui/phone/around";

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** `HH:mm` on a fixed day, for the pickers, or `null`. */
function timeOnADay(time: string | null | undefined): Date | null {
  const match = time ? TIME.exec(time) : null;
  return match
    ? new Date(2023, 0, 1, Number(match[1]), Number(match[2]))
    : null;
}

/**
 * `HH:mm` as the time field writes it: "6:30 PM", "9:00 PM". The words both
 * apps share (`formatDueTimeLabel`), with the minutes always written as the
 * boards draw a time field, and never the phone's locale, so a time reads
 * the same on web and on a phone set to the 24-hour clock. Empty for
 * anything that is not a time.
 */
export function formatTimeLabel(time: string | null | undefined): string {
  return time && TIME.test(time)
    ? formatDueTimeLabel(time, { minutes: "always" })
    : "";
}

type DateFieldProps = {
  /** The picked day, `YYYY-MM-DD`, or `null`. */
  value: string | null;
  onChange: (day: string) => void;
  /**
   * What the date is: the pill's name, and the bubble's. "Due". Inside
   * a `Field`, its label, and then it can be left out.
   */
  label?: string;
  /** What the dashed pill says while no day is picked: "Add a date". */
  placeholder?: string;
  /** The first and last day that can be picked. */
  min?: string;
  max?: string;
  size?: PickerSize;
  disabled?: boolean;
  /** Frapp's guess, drawn dashed until a person picks (a suggested task's). */
  dashed?: boolean;
  /** Today, for a test or a gallery that must not move. */
  now?: Date;
};

/**
 * A date is picked, never typed. The pill reads the day written out
 * ("Saturday, December 12", with the year only when it is not this one),
 * the same words as web's, and opens the phone's own calendar: on an
 * iPhone in a bubble right beside the pill, where each day tapped is the
 * value at once and a tap outside puts it away, never a sheet; on Android
 * as the system's dialog. Web draws its own month under the pill; a
 * phone's own date picker is the one a thumb already knows.
 *
 * A day is an ISO day (`YYYY-MM-DD`) in the person's own time zone.
 */
export function DateField({
  value,
  onChange,
  label,
  placeholder,
  min,
  max,
  size: step = "large",
  disabled = false,
  dashed = false,
  now,
}: DateFieldProps) {
  const accent = useAccent();
  // Inside a `Field`, its label names the pill and the bubble, and its error
  // marks the pill and is read with it (`PickerPill`).
  const field = useFieldControl();
  const name = label ?? field?.label;
  const pill = useRef<View>(null);
  const [beside, setBeside] = useState<Box | null>(null);
  const today = now ?? new Date();
  const at = (value ? parseBareDateLocalNoon(value) : null) ?? today;
  const minimumDate = (min ? parseBareDateLocalNoon(min) : null) ?? undefined;
  const maximumDate = (max ? parseBareDateLocalNoon(max) : null) ?? undefined;
  const pick = (picked: Date) => {
    const day = localIsoDate(picked);
    if (day === value) return;
    selectionHaptic();
    onChange(day);
  };
  return (
    <>
      <View ref={pill} collapsable={false} style={styles.anchor}>
        <PickerPill
          shown={value ? formatWeekdayDay(value, today) : null}
          placeholder={placeholder}
          label={name}
          size={step}
          held={beside !== null}
          disabled={disabled}
          dashed={dashed}
          onPress={() => {
            if (Platform.OS === "android") {
              Keyboard.dismiss();
              DateTimePickerAndroid.open({
                value: at,
                mode: "date",
                minimumDate,
                maximumDate,
                onValueChange: (_event, picked) => pick(picked),
              });
            } else {
              openBeside(pill.current, setBeside);
            }
          }}
        />
      </View>
      <Popover at={beside} label={name} onClose={() => setBeside(null)}>
        <DateTimePicker
          value={at}
          mode="date"
          display="inline"
          themeVariant="dark"
          accentColor={accent.text}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          // Each day tapped is the value at once, and a tap outside puts
          // the bubble away: the calendar also reports a change when only
          // its month or year is turned, so a change can't close it.
          onValueChange={(_event, picked) => pick(picked)}
        />
      </Popover>
    </>
  );
}

type TimeFieldProps = {
  /** The picked time, `HH:mm` on the 24-hour clock, or `null`. */
  value: string | null;
  onChange: (time: string) => void;
  /**
   * What the time is: the pill's name, and the bubble's. "Starts".
   * Inside a `Field`, its label, and then it can be left out.
   */
  label?: string;
  /** What the dashed pill says while no time is picked: "Add a time". */
  placeholder?: string;
  /** Where the picker opens while no time is picked: an end field follows its start. */
  anchor?: string;
  size?: PickerSize;
  disabled?: boolean;
};

/**
 * A time is picked, never typed. The pill reads the time as a clock
 * writes it ("6:30 PM"), the same words as web's, and opens the phone's own
 * time picker: on an iPhone the wheels in a bubble right beside the pill,
 * where a tap outside puts them away, never a sheet; on Android the
 * system's clock. Any minute can be picked: times are not
 * locked to steps.
 */
export function TimeField({
  value,
  onChange,
  label,
  placeholder,
  anchor = "19:00",
  size: step = "large",
  disabled = false,
}: TimeFieldProps) {
  const field = useFieldControl();
  const name = label ?? field?.label;
  const pill = useRef<View>(null);
  const [beside, setBeside] = useState<Box | null>(null);
  const at =
    timeOnADay(value) ?? timeOnADay(anchor) ?? new Date(2023, 0, 1, 19);
  const pick = (picked: Date) => {
    const time = localClock(picked);
    if (time !== value) onChange(time);
  };
  return (
    <>
      <View ref={pill} collapsable={false} style={styles.anchor}>
        <PickerPill
          shown={value ? formatTimeLabel(value) : null}
          placeholder={placeholder}
          label={name}
          size={step}
          held={beside !== null}
          disabled={disabled}
          onPress={() => {
            if (Platform.OS === "android") {
              Keyboard.dismiss();
              DateTimePickerAndroid.open({
                value: at,
                mode: "time",
                onValueChange: (_event, picked) => {
                  // The dialog's OK is the commit, and is felt. The wheels
                  // on an iPhone tick by themselves.
                  if (localClock(picked) !== value) selectionHaptic();
                  pick(picked);
                },
              });
            } else {
              openBeside(pill.current, setBeside);
            }
          }}
        />
      </View>
      <Popover at={beside} label={name} onClose={() => setBeside(null)}>
        <DateTimePicker
          value={at}
          mode="time"
          display="spinner"
          themeVariant="dark"
          // The wheels turn through many values on the way to one, so the
          // bubble stays up until a tap outside.
          onValueChange={(_event, picked) => pick(picked)}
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

import { useState } from "react";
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
import { selectionHaptic } from "@/lib/haptics";
import { size, space } from "../theme";
import { useFieldControl } from "./field";
import { PickerPill, type PickerSize } from "./picker";
import { useAccent } from "./provider";
import { Sheet } from "./sheet";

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
   * What the date is: the sheet's title and the pill's name. "Due". Inside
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
  /** Today, for a test or a gallery that must not move. */
  now?: Date;
};

/**
 * A date is picked, never typed (P7.6). The pill reads the day written out
 * ("Saturday, December 12", with the year only when it is not this one),
 * the same words as web's, and opens the phone's own calendar: in a sheet
 * on an iPhone, where each day tapped is the value at once and Done closes
 * it, and as the system's dialog on Android. Web draws its own month under
 * the pill; a phone's own date picker is the one a thumb already knows.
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
  size: step = "small",
  disabled = false,
  now,
}: DateFieldProps) {
  const accent = useAccent();
  // Inside a `Field`, its label names the pill and the sheet, and its error
  // marks the pill and is read with it (`PickerPill`).
  const field = useFieldControl();
  const name = label ?? field?.label;
  const [open, setOpen] = useState(false);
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
      <PickerPill
        shown={value ? formatWeekdayDay(value, today) : null}
        placeholder={placeholder}
        label={name}
        size={step}
        held={open}
        disabled={disabled}
        onPress={() => {
          Keyboard.dismiss();
          if (Platform.OS === "android") {
            DateTimePickerAndroid.open({
              value: at,
              mode: "date",
              minimumDate,
              maximumDate,
              onValueChange: (_event, picked) => pick(picked),
            });
          } else {
            setOpen(true);
          }
        }}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={name}>
        <View style={styles.calendar}>
          <DateTimePicker
            value={at}
            mode="date"
            display="inline"
            themeVariant="dark"
            accentColor={accent.text}
            minimumDate={minimumDate}
            maximumDate={maximumDate}
            // Each day tapped is the value at once, and Done closes: the
            // calendar also reports a change when only its month or year
            // is turned, so a change can't be what closes the sheet.
            onValueChange={(_event, picked) => pick(picked)}
          />
        </View>
      </Sheet>
    </>
  );
}

type TimeFieldProps = {
  /** The picked time, `HH:mm` on the 24-hour clock, or `null`. */
  value: string | null;
  onChange: (time: string) => void;
  /**
   * What the time is: the sheet's title and the pill's name. "Starts".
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
 * A time is picked, never typed (P7.6). The pill reads the time as a clock
 * writes it ("6:30 PM"), the same words as web's, and opens the phone's own
 * time picker: the wheels in a sheet on an iPhone, where Done closes it, and
 * the system's clock on Android. Any minute can be picked: times are not
 * locked to steps.
 */
export function TimeField({
  value,
  onChange,
  label,
  placeholder,
  anchor = "19:00",
  size: step = "small",
  disabled = false,
}: TimeFieldProps) {
  const field = useFieldControl();
  const name = label ?? field?.label;
  const [open, setOpen] = useState(false);
  const at =
    timeOnADay(value) ?? timeOnADay(anchor) ?? new Date(2023, 0, 1, 19);
  const pick = (picked: Date) => {
    const time = localClock(picked);
    if (time !== value) onChange(time);
  };
  return (
    <>
      <PickerPill
        shown={value ? formatTimeLabel(value) : null}
        placeholder={placeholder}
        label={name}
        size={step}
        held={open}
        disabled={disabled}
        onPress={() => {
          Keyboard.dismiss();
          if (Platform.OS === "android") {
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
            setOpen(true);
          }
        }}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={name}>
        <View style={styles.wheels}>
          <DateTimePicker
            value={at}
            mode="time"
            display="spinner"
            themeVariant="dark"
            // The wheels turn through many values on the way to one, so the
            // sheet stays up until Done.
            onValueChange={(_event, picked) => pick(picked)}
          />
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  calendar: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
  wheels: { alignItems: "center", paddingBottom: space[2] },
});

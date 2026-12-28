import {
  formatWeekdayDay,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import type { PickerSize } from "../picker-pill/picker-pill.phone";
import { SystemPicker } from "../system-picker/system-picker.phone";
import type { DateFieldProps } from "./date-field.model";

const noonOf = (day: string | null | undefined) =>
  day ? (parseBareDateLocalNoon(day) ?? undefined) : undefined;

/** A day on a pill, which opens the phone's own calendar. */
export function DateField({
  value,
  min,
  max,
  now,
  ...said
}: DateFieldProps & {
  size?: PickerSize;
}) {
  const today = now ?? new Date();
  return (
    <SystemPicker
      {...said}
      mode="date"
      value={value}
      shown={value ? formatWeekdayDay(value, today) : null}
      at={noonOf(value) ?? today}
      read={localIsoDate}
      minimumDate={noonOf(min)}
      maximumDate={noonOf(max)}
    />
  );
}

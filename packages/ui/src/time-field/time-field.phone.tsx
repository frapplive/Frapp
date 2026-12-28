import { localClock } from "@repo/formatting";
import type { PickerSize } from "../picker-pill/picker-pill.phone";
import { SystemPicker } from "../system-picker/system-picker.phone";
import {
  EVENING,
  formatTimeLabel,
  type TimeFieldProps,
  timeOnADay,
} from "./time-field.model";

export { EVENING, formatTimeLabel, timeOnADay } from "./time-field.model";

/** A time on a pill, which opens the phone's own wheels or clock. */
export function TimeField({
  value,
  anchor,
  ...said
}: TimeFieldProps & {
  size?: PickerSize;
}) {
  return (
    <SystemPicker
      {...said}
      mode="time"
      value={value}
      shown={value ? formatTimeLabel(value) : null}
      at={timeOnADay(value) ?? timeOnADay(anchor) ?? timeOnADay(EVENING)!}
      read={localClock}
    />
  );
}

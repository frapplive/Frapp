"use client";

import { formatWeekdayDay, localIsoDate } from "@repo/formatting";
import { useState } from "react";
import { useFieldControl } from "../field-control/field-control.web";
import { Month } from "../month/month.web";
import { PickerPill, type PickerSize } from "../picker-pill/picker-pill.web";
import { Popover } from "../popover/popover.web";
import type { DateFieldProps } from "./date-field.model";

/** A day on a pill, which opens a month to pick another from. */
export function DateField({
  value,
  onChange,
  label,
  placeholder,
  min,
  max,
  size = "small",
  disabled = false,
  now,
  dashed,
}: DateFieldProps & { size?: PickerSize }) {
  const [open, setOpen] = useState(false);
  // Inside a `Field`, its label names the pill (`PickerPill` reads it) and
  // what the pill opens; its error marks the pill and is read with it.
  const field = useFieldControl();
  const name = label ?? field?.label;
  const today = now ?? new Date();
  return (
    <Popover
      track="date-field: name"
      open={open}
      onOpenChange={setOpen}
      width="content"
      label={name}
      padded={false}
      className="fr:gap-2 fr:p-3"
      trigger={
        <PickerPill
          shown={value ? formatWeekdayDay(value, today) : null}
          placeholder={placeholder}
          label={name}
          size={size}
          disabled={disabled}
          aria-haspopup="dialog"
          dashed={dashed}
        />
      }
    >
      <Month
        value={value}
        today={localIsoDate(today)}
        min={min}
        max={max}
        onPick={(day) => {
          setOpen(false);
          if (day !== value) onChange(day);
        }}
      />
    </Popover>
  );
}

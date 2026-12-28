"use client";

import type { ComponentPropsWithRef } from "react";
import type { ControlSize } from "../control-size/control-size";
import { useFieldControl } from "../field-control/field-control.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { PLATE_FOCUS_CLASSES, useOnPlate } from "../stands-on/stands-on.web";
import { Symbol } from "../symbol/symbol.web";
import type { PickerPillLook } from "./picker-pill.look";
import { pickerPillOf, type PickerPillSaid } from "./picker-pill.model";

const uiClass = webLook<PickerPillLook>("picker-pill");

const PLACE_CLASS = `fr:inline-flex fr:cursor-pointer fr:font-sans fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default fr:disabled:opacity-disabled ${REACH_CLASS}`;

/**
 * `small` (32), `base` (36) beside a button or a field of that size, or `chip`
 * (26) in a dense row.
 */
export type PickerSize = Extract<ControlSize, "chip" | "small" | "base">;

export type PickerPillProps = PickerPillSaid & { size?: PickerSize } & Omit<
    ComponentPropsWithRef<"button">,
    | keyof PickerPillSaid
    | "value"
    | "className"
    | "children"
    | "aria-label"
    | "aria-labelledby"
  >;

/**
 * The pill every picker shows its value on, whatever it picks. Inside a
 * `Field` it takes the field's label; outside one, `label` names it.
 */
export function PickerPill({
  shown,
  placeholder,
  label,
  lead,
  dashed,
  warn,
  on,
  size = "small",
  id,
  ...props
}: PickerPillProps) {
  const field = useFieldControl();
  const plate = useOnPlate();
  const { empty, words, name, pill, inside, live } = pickerPillOf(
    { shown, placeholder, label, dashed, warn, on, disabled: props.disabled },
    { plate, size, invalid: field?.invalid },
  );
  const pillId = id ?? field?.id;
  const focusClass = plate ? PLATE_FOCUS_CLASSES[plate] : FOCUS_CLASS;
  return (
    <button
      type="button"
      id={pillId}
      aria-label={label && !field ? name : undefined}
      aria-labelledby={
        field && pillId ? `${field.labelId} ${pillId}-value` : undefined
      }
      aria-describedby={field?.describedBy}
      aria-invalid={field?.invalid ? true : undefined}
      data-empty={empty ? "" : undefined}
      className={uiClass(
        "pill",
        { ...pill, ...live },
        `${PLACE_CLASS} ${focusClass}`,
      )}
      {...props}
    >
      {lead}
      <span
        id={field && pillId ? `${pillId}-value` : undefined}
        className={uiClass("words", inside, "fr:truncate")}
      >
        {words}
      </span>
      <span className={uiClass("chevron", inside)}>
        <Symbol name="expand" size="small" />
      </span>
    </button>
  );
}

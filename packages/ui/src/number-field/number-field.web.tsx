"use client";

import type { ComponentPropsWithRef, KeyboardEvent } from "react";
import {
  ENTRY_CLASS,
  filledPicks,
  useFieldControl,
} from "../field-control/field-control.web";
import { webLook } from "../look/web";
import type { NumberFieldLook } from "./number-field.look";
import {
  kept,
  longestOf,
  nameWith,
  type NumberFieldProps as Shared,
} from "./number-field.model";

const uiClass = webLook<NumberFieldLook>("number-field");

const FRAME_CLASS = "fr:inline-flex fr:shrink";
const BOX_CLASS = `fr:shrink fr:tabular-nums ${ENTRY_CLASS}`;
const UNIT_CLASS = "fr:shrink fr:whitespace-nowrap";

export type NumberFieldProps = Shared &
  Omit<
    ComponentPropsWithRef<"input">,
    keyof Shared | "size" | "type" | "min" | "max" | "className"
  > & {
    /** What ↑ and ↓ stop at, and land on from an empty box. */
    min?: number;
    /** `small` (32) beside a row's title, `chip` (26) in a dense row. */
    size?: "small" | "chip";
    /** Escape. Return `true` when it put something back, so the key stops here. */
    onRevert?: () => boolean;
  };

/**
 * ↑ and ↓ step it within `min` and `max`, and there is no native spinner.
 * Enter and leaving it are the caller's commit (`onCommit`), Escape its revert
 * (`onRevert`): Settings saves on its own (`SavedNumberRow`). In a form, with
 * no `onCommit`, Enter submits the form as a text field's would.
 */
export function NumberField(all: NumberFieldProps) {
  const {
    value,
    onChange,
    unit,
    min = 0,
    max,
    typed,
    size = "small",
    invalid = false,
    onCommit,
    onRevert,
    onKeyDown,
    onBlur,
    disabled,
    "aria-describedby": describedBy,
    ...props
  } = all;
  const field = useFieldControl();
  const picks = filledPicks(false, invalid || Boolean(field?.invalid));
  const step = (by: number) => {
    // From an empty box, or a lone point, either key lands on the least it
    // takes.
    const from = /\d/.test(value) ? Number(value) : null;
    let next = from === null ? min : from + by;
    if (next < min) next = min;
    if (max !== undefined && next > max) next = max;
    // Two places is the most a typed number keeps, and 2.3 - 1 has more.
    onChange(String(typed ? Math.round(next * 100) / 100 : next));
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    // A window marks an Escape used as it holds it for the field in it.
    if (event.defaultPrevented && event.key !== "Escape") return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      step(event.key === "ArrowUp" ? 1 : -1);
    } else if (event.key === "Enter" && onCommit) {
      // Without a commit of its own, Enter is the form's: it submits it.
      event.preventDefault();
      onCommit();
    } else if (event.key === "Escape" && onRevert?.()) {
      // Kept from the window or the dialog: Escape here only puts the
      // stored number back.
      event.preventDefault();
      event.stopPropagation();
    }
  };
  return (
    <span className={uiClass("frame", {}, FRAME_CLASS)}>
      <input
        type="text"
        inputMode={typed ? "decimal" : "numeric"}
        autoComplete="off"
        id={field?.id}
        aria-label={field ? undefined : nameWith(all)}
        aria-describedby={field?.describedBy ?? describedBy}
        aria-invalid={picks.wrong ? true : undefined}
        disabled={disabled}
        maxLength={longestOf(all)}
        value={value}
        onChange={(event) => {
          const next = kept(event.target.value, all);
          if (next !== null) onChange(next);
        }}
        onKeyDown={keys}
        onBlur={(event) => {
          onBlur?.(event);
          onCommit?.();
        }}
        className={uiClass(
          "box",
          {
            ...picks,
            focus: "typing",
            size: size === "chip" ? "chip" : undefined,
            off: disabled ? "disabled" : undefined,
          },
          BOX_CLASS,
        )}
        {...props}
      />
      {unit ? (
        <span aria-hidden="true" className={uiClass("unit", {}, UNIT_CLASS)}>
          {unit}
        </span>
      ) : null}
    </span>
  );
}

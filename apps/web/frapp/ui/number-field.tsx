"use client";

import type { ComponentPropsWithRef, KeyboardEvent } from "react";
import { cn } from "./cn";
import {
  FILLED_FIELD_CLASS,
  FILLED_FOCUS_CLASS,
  FILLED_HOVER_CLASS,
  FILLED_INVALID_CLASS,
} from "./filled-field";
import { useFieldControl } from "./field";

/**
 * A whole number typed in place (#7573): a small right-aligned box at a
 * picker pill's height, with its unit after it ("days", "points"), so a
 * number sits at the end of its row as R12Chapter draws one ("Needs
 * follow-up after ··· [3] days") instead of a full-width field stacked
 * under a label. Before it, every number in Settings was a `TextField`.
 *
 * It takes digits only, up to `max`'s length (or what `typed` keeps); ↑ and ↓ step it within `min`
 * and `max` (from empty, either lands on `min`), and there is no native
 * spinner. Enter and leaving it are the caller's commit (`onCommit`),
 * Escape its revert (`onRevert`): Settings saves on its own
 * (`SavedNumberRow`). In a form, with no `onCommit`, Enter submits the form
 * as a text field's would.
 *
 * Inside a `Field` it takes the field's label and error; outside one
 * (in a row) `label` names it.
 */
export type NumberFieldProps = Omit<
  ComponentPropsWithRef<"input">,
  "value" | "onChange" | "size" | "type" | "min" | "max"
> & {
  /** What the box shows: digits, or "" for none. */
  value: string;
  /** Called with digits only, never past `max`'s length. */
  onChange: (next: string) => void;
  /** What the box is, for a screen reader, outside a `Field`. */
  label?: string;
  /** The unit after the box: "days". */
  unit?: string;
  min?: number;
  max?: number;
  /**
   * For a number that isn't whole (hours to owe, "1.5"): what the box keeps
   * of what was typed, in place of digits up to `max`'s length.
   */
  typed?: (text: string) => string;
  /** `small` (32) beside a row's title, `chip` (26) in a dense row. */
  size?: "small" | "chip";
  invalid?: boolean;
  /** Enter, or leaving the box. */
  onCommit?: () => void;
  /** Escape. Return `true` when it put something back, so the key stops here. */
  onRevert?: () => boolean;
};

const SIZE_CLASSES = {
  small: "fr:h-control-small fr:text-label",
  chip: "fr:h-chip fr:text-meta",
} as const;

export function NumberField({
  value,
  onChange,
  label,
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
  className,
  ...props
}: NumberFieldProps) {
  const field = useFieldControl();
  // What `typed` keeps can be longer than its `max`: "1.25" of 500.
  const longest = max === undefined || typed ? undefined : String(max).length;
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
    if (event.defaultPrevented) return;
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
    <span className={cn("fr:inline-flex fr:items-center fr:gap-2", className)}>
      <input
        type="text"
        inputMode={typed ? "decimal" : "numeric"}
        autoComplete="off"
        id={field?.id}
        // The unit beside it is hidden from a screen reader, so the name
        // carries it: "Needs follow-up after (days)".
        aria-label={
          field || !label ? undefined : unit ? `${label} (${unit})` : label
        }
        aria-describedby={field?.describedBy ?? props["aria-describedby"]}
        aria-invalid={invalid || field?.invalid ? true : undefined}
        maxLength={longest}
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          if (typed) {
            onChange(typed(next));
            return;
          }
          if (!/^\d*$/.test(next)) return;
          if (longest !== undefined && next.length > longest) return;
          onChange(next);
        }}
        onKeyDown={keys}
        onBlur={(event) => {
          onBlur?.(event);
          onCommit?.();
        }}
        className={cn(
          "fr:w-number-field fr:min-w-0 fr:px-2.5 fr:text-right fr:font-sans fr:text-text fr:tabular-nums fr:outline-none fr:placeholder:text-text-faint fr:disabled:cursor-default fr:disabled:opacity-disabled fr:disabled:hover:border-line-strong fr:disabled:hover:bg-fill-field",
          FILLED_FIELD_CLASS,
          FILLED_HOVER_CLASS,
          FILLED_FOCUS_CLASS,
          FILLED_INVALID_CLASS,
          SIZE_CLASSES[size],
        )}
        {...props}
      />
      {unit ? (
        <span
          aria-hidden="true"
          className="fr:text-label fr:whitespace-nowrap fr:text-text-muted"
        >
          {unit}
        </span>
      ) : null}
    </span>
  );
}

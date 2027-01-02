"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithRef } from "react";
import { growField } from "../grow-field/grow-field.web";
import { type PaperFieldProps, type PENS, written } from "./paper-field.model";

/**
 * As tall as its words, with no cap: they are read whole once they are saved,
 * and a field that scrolled inside itself hid the start of a long name.
 */
const FIELD_CLASS =
  "fr:m-0 fr:block fr:w-full fr:resize-none fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:outline-none";

/** `PENS`, as classes. */
const PEN_CLASSES = {
  end: "fr:caret-paper-ink fr:placeholder:text-paper-ink-muted",
  ticket: "fr:caret-paper-ink-light fr:placeholder:text-paper-ink-light",
  task: "fr:caret-paper-ink-light fr:placeholder:text-paper-ink-light-muted",
  page: "fr:caret-text fr:placeholder:text-text-muted",
} as const satisfies Record<keyof typeof PENS, string>;

export function PaperField({
  at: atClass,
  on = "end",
  breaks = false,
  value,
  onChange,
  label,
  onKeyDown,
  ref,
  ...rest
}: PaperFieldProps & {
  /** The classes of the words it stands in place of. */
  at: string;
} & Omit<
    ComponentPropsWithRef<"textarea">,
    keyof PaperFieldProps | "rows" | "className" | "aria-label"
  >) {
  const own = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => growField(own.current), [value]);
  return (
    <textarea
      placeholder={label}
      {...rest}
      ref={(node) => {
        own.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
      rows={1}
      aria-label={label}
      value={value}
      onChange={({ target }) => onChange(written(target.value, breaks))}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (
          !breaks &&
          event.key === "Enter" &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
        }
      }}
      className={`${atClass} ${FIELD_CLASS} ${PEN_CLASSES[on]}`}
    />
  );
}

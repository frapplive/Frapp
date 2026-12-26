"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { growField } from "./grow-field";

/** The field draws nothing of its own: the paper it is on is its box. */
const PAPER_FIELD_CLASS =
  "fr:m-0 fr:block fr:max-h-field-area-tall fr:w-full fr:resize-none fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:caret-paper-ink fr:outline-none fr:placeholder:text-paper-ink-muted";

/**
 * Typing on a sheet of paper, in the words' own place and dress (`at`): a new
 * event's name on its ticket, a step on its note. Long words wrap. The
 * phone's `ui/paper-field.tsx` on web.
 */
export function PaperField({
  at: atClass,
  breaks = false,
  value,
  onChange,
  label,
  onKeyDown,
  ref,
  ...rest
}: Omit<
  ComponentPropsWithRef<"textarea">,
  "value" | "onChange" | "rows" | "className" | "aria-label"
> & {
  at: string;
  /** Enter starts a new line. */
  breaks?: boolean;
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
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
      onChange={({ target }) =>
        onChange(breaks ? target.value : target.value.replace(/\s*\n\s*/g, " "))
      }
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
      className={cn(atClass, PAPER_FIELD_CLASS)}
    />
  );
}

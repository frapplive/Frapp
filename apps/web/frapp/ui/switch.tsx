"use client";

import type { ComponentPropsWithRef } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";

/**
 * A switch: one setting that is on or off, and takes effect the moment it
 * is pressed (rulebook § 9, "Settings save on their own"). The boards' `.tg`,
 * first needed by a channel's details ("Pinned to the top of your list",
 * R15Messages).
 *
 * On wears the chapter's colour, because a switch that is on is a thing
 * that is on (principle 25); off is a quiet track. It is a button with
 * `role="switch"`, so Space and Enter flip it and a screen reader says which
 * way it is. It has no words of its own: the row it sits in names it, and
 * `label` says the same to a screen reader.
 *
 * `cn` doesn't merge, so the two states are whole lists.
 */
const TRACK_CLASS =
  "fr:relative fr:inline-flex fr:h-icon fr:w-control fr:shrink-0 fr:cursor-pointer fr:items-center fr:rounded-full fr:border-0 fr:p-0.5 fr:transition-colors fr:disabled:cursor-default fr:disabled:opacity-disabled";

const TRACK_STATE_CLASSES = {
  on: "fr:bg-accent-primary",
  off: "fr:bg-fill-active",
} as const;

const KNOB_CLASS =
  "fr:block fr:size-icon-small fr:rounded-full fr:transition-transform";

const KNOB_STATE_CLASSES = {
  on: "fr:translate-x-4 fr:bg-accent-on-primary",
  off: "fr:translate-x-0 fr:bg-text-muted",
} as const;

export function Switch({
  checked,
  onCheckedChange,
  label,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "onChange" | "children"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** What it turns on, for a screen reader: the words of its row. */
  label: string;
}) {
  const state = checked ? "on" : "off";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        TRACK_CLASS,
        TRACK_STATE_CLASSES[state],
        FOCUS_CLASS,
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(KNOB_CLASS, KNOB_STATE_CLASSES[state])}
      />
    </button>
  );
}

"use client";

import type { ComponentPropsWithRef } from "react";
import { LOCKED_WORDS } from "@repo/validation";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { LockedValue } from "./locked";
import { pressAttributes } from "./press-name";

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
 * A viewer who can't change it sees a fact, not a greyed switch (Paul,
 * 2026-12-14): pass `locked` (the reason, or `true` for the plain one) and
 * it draws "On" or "Off" with a lock whose word says why. `disabled` stays
 * for a moment it can't be pressed (a save out, offline).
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
  track,
  locked,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "onChange" | "children"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** What it turns on, for a screen reader: the words of its row. */
  label: string;
  /** Its recorded name when its words are built at runtime (`press-name.ts`). */
  track?: string;
  /** The viewer can't change it: why, or `true` for the plain reason. */
  locked?: string | boolean | null;
}) {
  if (locked) {
    return (
      <LockedValue
        why={typeof locked === "string" ? locked : null}
        className={className}
      >
        {checked ? LOCKED_WORDS.on : LOCKED_WORDS.off}
      </LockedValue>
    );
  }
  const state = checked ? "on" : "off";
  return (
    <button
      {...pressAttributes(track ?? label)}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        TRACK_CLASS,
        TRACK_STATE_CLASSES[state],
        FOCUS_CLASS,
        REACH_CLASS,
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

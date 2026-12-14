"use client";

import { S } from "./symbol";
import {
  eventTypeColorKeyOrNull,
  type EventTypeColorKey,
} from "@repo/validation";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";

/**
 * A chip. States are squared and controls are round:
 *
 * - a **state** chip says something about a thing (a role, a type, "Draft")
 *   and is squared;
 * - a **picked** chip is a value someone chose and can take away (a person in
 *   a task's People row, a filter that is on) and is a pill with an X.
 *
 * `tone="on"` is the chapter's colour, for a chip that is selected or on.
 * Status is a symbol, never a chip (principle 7); `ok` is for the rare boxed
 * state the boards draw (a type that is picked, a step that is complete).
 */
const CHIP_BASE_CLASS =
  "fr:inline-flex fr:h-chip fr:shrink-0 fr:items-center fr:gap-1.5 fr:border fr:text-meta fr:font-semibold fr:whitespace-nowrap";

const CHIP_TONE_CLASSES = {
  plain: "fr:border-line-strong fr:text-text",
  on: "fr:border-accent-border fr:bg-accent-subtle-bg fr:text-accent-text",
  ok: "fr:border-ok-edge fr:bg-ok-wash fr:text-ok",
} as const;

/** A picked chip is always the plain tone on the field's fill: `cn` doesn't merge. */
const CHIP_PICKED_CLASS =
  "fr:rounded-full fr:border-line-strong fr:bg-fill-field fr:pr-1 fr:pl-2.5 fr:text-text";

/** A picked chip whose value is wrong: an address that isn't one (R15Directory). */
const CHIP_PICKED_WRONG_CLASS =
  "fr:rounded-full fr:border-bad fr:bg-fill-field fr:pr-1 fr:pl-2.5 fr:text-bad";

export type ChipTone = keyof typeof CHIP_TONE_CLASSES;

/**
 * A picked chip's X is drawn one symbol big (20) inside a 26 chip, under the
 * smallest control. A box that draws nothing takes the press across the
 * smallest control's size (32), and across the touch size (44) where the
 * pointer is a finger. The box is the button's own `::before`, so a press on
 * it is a press on the X.
 *
 * The box ends at the chip's own right edge (the chip's `pr-1`) and grows
 * back over the chip's words, which take no press of their own, so it never
 * reaches sideways into what sits beside the chip (the next chip, the field
 * people type in). Up and down it is centred, and stands past the chip.
 */
const CHIP_REMOVE_REACH_CLASS =
  "fr:relative fr:before:absolute fr:before:top-1/2 fr:before:-right-1 fr:before:size-control-small fr:before:-translate-y-1/2 fr:pointer-coarse:before:size-touch";

export function Chip({
  tone = "plain",
  lead,
  onPress,
  pressed,
  onRemove,
  removeLabel,
  wrong = false,
  tint = null,
  className,
  children,
}: {
  tone?: ChipTone;
  /** A dot in a type's colour, a small face, a symbol. */
  lead?: ReactNode;
  /** Makes the chip a button: a filter that turns on and off. */
  onPress?: () => void;
  /** With `onPress`: whether it is on. It then wears the chapter's colour. */
  pressed?: boolean;
  /** Makes it a picked chip: a pill with an X that takes the value away. */
  onRemove?: () => void;
  /** The X's name: "Remove Jordan Ellis". Required with `onRemove`. */
  removeLabel?: string;
  /** With `onRemove`: the picked value is wrong, so the chip is red. */
  wrong?: boolean;
  /**
   * A role's own colour (#7833): its border and words wear it, as the
   * phone's role chips do. Not with `tone`, `pressed` or `wrong`.
   */
  tint?: string | null;
  className?: string;
  children: ReactNode;
}) {
  const paint = tint && !wrong ? { borderColor: tint, color: tint } : undefined;
  const shown = pressed ? "on" : tone;
  const lookClass = onRemove
    ? wrong
      ? CHIP_PICKED_WRONG_CLASS
      : CHIP_PICKED_CLASS
    : cn("fr:rounded-chip fr:px-2.5", CHIP_TONE_CLASSES[shown]);
  const body = (
    <>
      {lead}
      {children}
    </>
  );
  if (onPress && !onRemove) {
    return (
      <button
        type="button"
        aria-pressed={pressed}
        onClick={onPress}
        className={cn(
          CHIP_BASE_CLASS,
          lookClass,
          "fr:cursor-pointer fr:transition-colors fr:hover:bg-fill-hover fr:aria-pressed:hover:bg-accent-subtle-bg",
          FOCUS_CLASS,
          className,
        )}
      >
        {body}
      </button>
    );
  }
  return (
    <span className={cn(CHIP_BASE_CLASS, lookClass, className)} style={paint}>
      {body}
      {onRemove ? (
        <button
          type="button"
          aria-label={removeLabel}
          onClick={onRemove}
          className={cn(
            "fr:grid fr:size-icon fr:cursor-pointer fr:place-items-center fr:rounded-full fr:text-text-muted fr:transition-colors fr:hover:bg-fill-active fr:hover:text-text",
            CHIP_REMOVE_REACH_CLASS,
            FOCUS_CLASS,
          )}
        >
          <S.close aria-hidden="true" className="fr:size-icon-small" />
        </button>
      ) : null}
    </span>
  );
}

/**
 * An event type's colour as a fill, by its key (`eventTypeColor` in the
 * tokens): a chip's or a row's dot, an event card's stripe.
 */
export const EVENT_COLOR_CLASSES = {
  amber: "fr:bg-event-amber",
  coral: "fr:bg-event-coral",
  sky: "fr:bg-event-sky",
  pink: "fr:bg-event-pink",
  sand: "fr:bg-event-sand",
  lime: "fr:bg-event-lime",
  teal: "fr:bg-event-teal",
  green: "fr:bg-event-green",
} as const satisfies Record<EventTypeColorKey, string>;

export type EventColor = EventTypeColorKey;

/**
 * An event type's colour key, or `null` for one this client doesn't know:
 * the shared guard (`eventTypeColorKeyOrNull`), so a key added there is a
 * type error here until it has a colour.
 */
export const eventColorOf = eventTypeColorKeyOrNull;

/** The dot a chip or a row leads with, in an event type's colour. */
export function EventDot({
  type,
}: {
  /** The event type's colour key (`eventTypeColor` in the tokens). */
  type: EventColor;
}) {
  return (
    <i
      aria-hidden="true"
      className={cn(
        "fr:block fr:size-dot fr:shrink-0 fr:rounded-full",
        EVENT_COLOR_CLASSES[type],
      )}
    />
  );
}

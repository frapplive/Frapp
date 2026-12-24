"use client";

import {
  eventTypeColorKeyOrNull,
  type EventTypeColorKey,
} from "@repo/validation";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS, goThenKeepFocus, REACH_CLASS } from "./focus";
import { pressAttributes } from "./press-name";
import { S } from "./symbol";

/**
 * A chip. States are squared and controls are round:
 *
 * - a **state** chip says something about a thing (a role, a type, "Draft")
 *   and is squared;
 * - a **picked** chip is a value someone chose and can take away (a person in
 *   a task's People row, a filter that is on) and is a pill with an X.
 *
 * `tone="on"` is the chapter's colour, for a chip that is selected or on.
 * Status is a symbol, never a chip; `ok` is for the rare boxed
 * state the boards draw (a type that is picked, a step that is complete).
 */
const CHIP_BASE_CLASS =
  "fr:inline-flex fr:h-chip fr:shrink-0 fr:items-center fr:gap-1.5 fr:border fr:text-meta fr:font-semibold fr:whitespace-nowrap";

const CHIP_TONE_CLASSES = {
  plain: "fr:border-line-strong fr:text-text",
  on: "fr:border-accent-border fr:bg-accent-subtle-bg fr:text-accent-text",
  ok: "fr:border-ok-edge fr:bg-ok-wash fr:text-ok",
} as const;

/**
 * A chip that toggles is a control (#8315): the quiet button's fill with no
 * edge, the chapter's tint while on. `cn` doesn't merge, so each state is
 * its whole list.
 */
const CHIP_TOGGLE_CLASSES = {
  off: "fr:rounded-chip fr:px-2.5 fr:border-transparent fr:bg-fill-control fr:text-text fr:hover:bg-fill-control-hover",
  on: "fr:rounded-chip fr:px-2.5 fr:border-transparent fr:bg-accent-subtle-bg fr:text-accent-text",
} as const;

/** A picked chip is a control too: the plain tone on the control's fill. */
const CHIP_PICKED_CLASS =
  "fr:rounded-full fr:border-transparent fr:bg-fill-control fr:pr-1 fr:pl-2.5 fr:text-text";

/** A picked value that can't be taken away here: the same pill, with no X. */
const CHIP_FIXED_CLASS =
  "fr:rounded-full fr:border-transparent fr:bg-fill-control fr:px-2.5 fr:text-text";

/**
 * An offered chip: the picked chip's pill before it is picked, its last word
 * adding it ("Alumni 62 Add").
 */
const CHIP_OFFERED_CLASS =
  "fr:rounded-full fr:border-transparent fr:bg-fill-control fr:px-2.5 fr:text-text fr:hover:bg-fill-control-hover";

/** A picked chip whose value is wrong: an address that isn't one (R15Directory). */
const CHIP_PICKED_WRONG_CLASS =
  "fr:rounded-full fr:border-bad fr:bg-fill-control fr:pr-1 fr:pl-2.5 fr:text-bad";

export type ChipTone = keyof typeof CHIP_TONE_CLASSES;

/**
 * A picked chip's X is drawn one symbol big (20) inside a 26 chip, under the
 * smallest control. It takes the tree's reach (`REACH_CLASS`): across the
 * touch size (44) where the pointer is a finger, and here across the
 * smallest control's size (32) where it is not. Centred on the X, the 44
 * stands 9 above and below the chip and 8 past its right edge, so a row of
 * chips that wraps leaves that much room under a coarse pointer (the New
 * message "To" line), and the box takes nothing meant for the next chip's X
 * or the field after it.
 */
const CHIP_REMOVE_CLASS =
  "fr:grid fr:size-icon fr:shrink-0 fr:cursor-pointer fr:place-items-center fr:rounded-full fr:text-text-muted fr:transition-colors fr:hover:bg-fill-active fr:hover:text-text fr:before:size-control-small";

export function Chip({
  tone = "plain",
  lead,
  onPress,
  pressed,
  offer,
  count = null,
  onRemove,
  removeLabel,
  fixed = false,
  wrong = false,
  tint = null,
  wash = null,
  className,
  children,
  track,
}: {
  tone?: ChipTone;
  /** A dot in a type's colour, a small face, a symbol. */
  lead?: ReactNode;
  /** Makes the chip a button: a filter that turns on and off. */
  onPress?: () => void;
  /** With `onPress`: whether it is on. It then wears the chapter's colour. */
  pressed?: boolean;
  /**
   * With `onPress`: the word a press does ("Add"), after a value that can be
   * picked. The chip is then the pill it is once picked.
   */
  offer?: string;
  /** How many a pill's value is ("Alumni 62"), kept when a long name is cut. */
  count?: number | null;
  /** Makes it a picked chip: a pill with an X that takes the value away. */
  onRemove?: () => void;
  /** The X's name: "Remove Jordan Ellis". Required with `onRemove`. */
  removeLabel?: string;
  /** A picked value with nothing to take away: the pill without its X. */
  fixed?: boolean;
  /** With `onRemove`: the picked value is wrong, so the chip is red. */
  wrong?: boolean;
  /**
   * A role's own colour (#7833): its border and words wear it, as the
   * phone's role chips do. Not with `tone`, `pressed` or `wrong`.
   */
  tint?: string | null;
  /**
   * With `tint`: a fill under it, for the one chip that leads (a member's
   * title, `roleChipFill` in `@repo/theme/role-tint`).
   */
  wash?: string | null;
  className?: string;
  children: ReactNode;
  /**
   * The name its presses are recorded under (#8313). A chip's words are
   * often a member's name or a filter's value, so they never are: an
   * unnamed chip is recorded unnamed.
   */
  track?: string;
}) {
  const paint =
    tint && !wrong
      ? wash
        ? { borderColor: tint, color: tint, backgroundColor: wash }
        : { borderColor: tint, color: tint }
      : undefined;
  const shown = pressed ? "on" : tone;
  const lookClass = onRemove
    ? wrong
      ? CHIP_PICKED_WRONG_CLASS
      : CHIP_PICKED_CLASS
    : onPress && offer
      ? CHIP_OFFERED_CLASS
      : onPress
        ? // `tone="on"` on an action chip ("Add role") wears the tint too, as
          // the phone's does.
          shown === "on"
          ? CHIP_TOGGLE_CLASSES.on
          : CHIP_TOGGLE_CLASSES.off
        : fixed
          ? CHIP_FIXED_CLASS
          : cn("fr:rounded-chip fr:px-2.5", CHIP_TONE_CLASSES[shown]);
  // A pill's words are someone's own (a role, a person, an address), so a long
  // one is cut to the row and what it does stays in sight.
  const pill = Boolean(onRemove || (onPress && offer) || fixed);
  const body = (
    <>
      {lead}
      {pill ? (
        <span className="fr:min-w-0 fr:truncate">{children}</span>
      ) : (
        children
      )}
      {count === null ? null : (
        <>
          {/* Read as two words; the flex gap alone draws the space. */}{" "}
          <span className="fr:shrink-0">{count}</span>
        </>
      )}
    </>
  );
  if (onPress && !onRemove) {
    return (
      <button
        {...pressAttributes(track)}
        type="button"
        aria-pressed={pressed}
        onClick={
          offer
            ? (event) => goThenKeepFocus(event.currentTarget, onPress)
            : onPress
        }
        className={cn(
          CHIP_BASE_CLASS,
          lookClass,
          pill && "fr:max-w-full",
          "fr:cursor-pointer fr:transition-colors",
          FOCUS_CLASS,
          REACH_CLASS,
          className,
        )}
      >
        {body}
        {offer ? (
          <>
            {" "}
            <span className="fr:shrink-0 fr:text-accent-text">{offer}</span>
          </>
        ) : null}
      </button>
    );
  }
  return (
    <span
      className={cn(
        CHIP_BASE_CLASS,
        lookClass,
        pill && "fr:max-w-full",
        className,
      )}
      style={paint}
    >
      {body}
      {onRemove ? (
        <button
          {...pressAttributes(track ? `${track}: remove` : "Remove chip")}
          type="button"
          aria-label={removeLabel}
          onClick={(event) => goThenKeepFocus(event.currentTarget, onRemove)}
          className={cn(CHIP_REMOVE_CLASS, REACH_CLASS, FOCUS_CLASS)}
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

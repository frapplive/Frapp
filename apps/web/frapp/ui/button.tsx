"use client";

import { Slot } from "@radix-ui/react-slot";
import type { ComponentPropsWithRef, MouseEvent } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { HoverWord } from "./hover-word";

/**
 * A button, sized to its words: never stretched across a pane (principle 12).
 *
 * - `main`: the one white filled action on a surface (principle 25).
 * - `quiet`: everything else that is worded: Cancel, Edit, Send back.
 * - `danger`: the confirming press of something that destroys ("Delete",
 *   "Remove"), inside the dialog that asked. Never on a page.
 * - `quietOn`: a quiet button whose thing is on, in the chapter's colour
 *   (the Filter button with filters on).
 * - `quietDanger`: a quiet button in red words, for the press that throws
 *   work away ("Discard") beside the one that keeps it.
 *
 * A main action is greyed until its requirement is met: pass `unmet` with the
 * reason ("Add a title first"). The button stays focusable and says why on
 * hover and to a screen reader, and a press does nothing (principle 13).
 * `pending` dims it in place while its work is in flight: no spinner, and
 * nothing moves (principle 14).
 */
const BUTTON_BASE_CLASS =
  "fr:inline-flex fr:shrink-0 fr:items-center fr:justify-center fr:gap-1.5 fr:rounded-button fr:border fr:text-label fr:font-bold fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default fr:disabled:opacity-disabled";

/**
 * A variant at rest and under the pointer. `cn` doesn't merge, so a button
 * that is held back (greyed or pending) takes its own whole list below
 * instead of these.
 */
const BUTTON_VARIANT_CLASSES = {
  main: "fr:cursor-pointer fr:border-transparent fr:bg-main-button fr:text-on-main-button fr:enabled:hover:bg-main-button-hover fr:enabled:active:bg-main-button-pressed",
  quiet:
    "fr:cursor-pointer fr:border-control-edge fr:bg-transparent fr:text-text fr:enabled:hover:bg-fill-hover fr:enabled:active:bg-fill-active fr:data-[state=open]:bg-fill-active",
  danger:
    "fr:cursor-pointer fr:border-transparent fr:bg-bad fr:text-on-bad fr:enabled:hover:bg-bad-hover fr:enabled:active:bg-bad-pressed",
  quietOn:
    "fr:cursor-pointer fr:border-accent-border fr:bg-accent-subtle-bg fr:text-accent-text",
  quietDanger:
    "fr:cursor-pointer fr:border-control-edge fr:bg-transparent fr:text-bad fr:enabled:hover:bg-fill-hover fr:enabled:active:bg-fill-active",
} as const;

/**
 * A variant held back: greyed until its requirement is met, or dimmed while
 * its work is in flight. Dimmed by colour, not by opacity, because the
 * button stays focusable and an opacity would dim its focus ring with it.
 */
const BUTTON_FILLED_HELD_CLASS =
  "fr:cursor-default fr:border-transparent fr:bg-main-button-off fr:text-on-main-button";
const BUTTON_QUIET_HELD_CLASS =
  "fr:cursor-default fr:border-line-strong fr:bg-transparent fr:text-text-off";

const BUTTON_HELD_CLASSES = {
  main: BUTTON_FILLED_HELD_CLASS,
  danger: BUTTON_FILLED_HELD_CLASS,
  quiet: BUTTON_QUIET_HELD_CLASS,
  quietOn: BUTTON_QUIET_HELD_CLASS,
  quietDanger: BUTTON_QUIET_HELD_CLASS,
} as const;

const BUTTON_SIZE_CLASSES = {
  base: "fr:h-control fr:px-4",
  small: "fr:h-control-small fr:px-3.5",
} as const;

type ButtonVariant = keyof typeof BUTTON_VARIANT_CLASSES;
type ButtonSize = keyof typeof BUTTON_SIZE_CLASSES;

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Why it can't be pressed yet. Greys it and shows the reason on hover. */
  unmet?: string | null;
  /** Its work is in flight: dimmed in place, and a second press does nothing. */
  pending?: boolean;
  /** Draw the one child (a link) as the button. */
  asChild?: boolean;
};

export function Button({
  variant = "quiet",
  size = "base",
  unmet,
  pending = false,
  asChild = false,
  className,
  onClick,
  type,
  ...props
}: ButtonProps) {
  const Element = asChild ? Slot : "button";
  const held = Boolean(unmet) || pending;
  return (
    <HoverWord word={unmet}>
      <Element
        type={asChild ? undefined : (type ?? "button")}
        aria-disabled={unmet ? true : undefined}
        aria-busy={pending ? true : undefined}
        className={cn(
          BUTTON_BASE_CLASS,
          held ? BUTTON_HELD_CLASSES[variant] : BUTTON_VARIANT_CLASSES[variant],
          BUTTON_SIZE_CLASSES[size],
          FOCUS_CLASS,
          className,
        )}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          if (held) {
            event.preventDefault();
            return;
          }
          onClick?.(event);
        }}
        {...props}
      />
    </HoverWord>
  );
}

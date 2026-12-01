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
  "fr:inline-flex fr:shrink-0 fr:cursor-pointer fr:items-center fr:justify-center fr:gap-1.5 fr:rounded-full fr:border fr:text-label fr:font-bold fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default fr:disabled:opacity-disabled fr:aria-disabled:cursor-default fr:aria-disabled:opacity-disabled fr:aria-busy:cursor-default fr:aria-busy:opacity-disabled";

const BUTTON_VARIANT_CLASSES = {
  main: "fr:border-transparent fr:bg-main-button fr:text-on-main-button fr:enabled:hover:bg-main-button-hover fr:enabled:active:bg-main-button-pressed",
  quiet:
    "fr:border-control-edge fr:bg-transparent fr:text-text fr:enabled:hover:bg-fill-hover fr:enabled:active:bg-fill-active fr:data-[state=open]:bg-fill-active",
  danger:
    "fr:border-transparent fr:bg-bad fr:text-on-bad fr:enabled:hover:bg-bad-hover fr:enabled:active:bg-bad-pressed",
  quietOn:
    "fr:border-accent-border fr:bg-accent-subtle-bg fr:text-accent-text fr:enabled:hover:bg-accent-subtle-bg",
  quietDanger:
    "fr:border-control-edge fr:bg-transparent fr:text-bad fr:enabled:hover:bg-fill-hover fr:enabled:active:bg-fill-active",
} as const;

const BUTTON_SIZE_CLASSES = {
  base: "fr:h-control fr:px-4",
  small: "fr:h-control-small fr:px-3.5",
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANT_CLASSES;
export type ButtonSize = keyof typeof BUTTON_SIZE_CLASSES;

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
          BUTTON_VARIANT_CLASSES[variant],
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

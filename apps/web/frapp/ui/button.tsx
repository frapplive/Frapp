"use client";

import { Slot } from "@radix-ui/react-slot";
import {
  useId,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cn } from "./cn";
import type { ControlSize } from "./control-size";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";
import { usePaneHeaderFold } from "./narrow";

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
 * reason ("Add a title first"). The button stays focusable, and a press does
 * nothing but show why (principle 13): the reason shows on hover, on
 * keyboard focus and on a click, as the phone shows it on a tap, and it is
 * the button's description for a screen reader whether or not it shows.
 * `pending` dims it in place while its work is in flight: no spinner, and
 * nothing moves (principle 14).
 *
 * A pane header's main action passes `glyph`: when the header has folded
 * to its tight form (#7670) the button is that symbol alone, square, its
 * words kept as its name and shown on hover. Without a glyph, a button in a
 * tight header truncates its words rather than run past the pane's edge.
 */
const BUTTON_BASE_CLASS =
  "fr:inline-flex fr:items-center fr:justify-center fr:gap-1.5 fr:rounded-button fr:border fr:text-label fr:font-bold fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default fr:disabled:opacity-disabled";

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
  "fr:cursor-default fr:border-line-strong fr:bg-transparent fr:text-text-faint";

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
} as const satisfies Record<ButtonSize, string>;

type ButtonVariant = keyof typeof BUTTON_VARIANT_CLASSES;
/** A button is `base` (36), or `small` (32). */
type ButtonSize = Extract<ControlSize, "base" | "small">;

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /**
   * Why it can't be pressed yet. Greys it, shows the reason on hover, focus
   * and a press, and makes it the button's description. Pass `null`, not
   * `undefined`, once it is met, so the button stays one node and keeps its
   * focus as the reason comes and goes.
   */
  unmet?: string | null;
  /** Its work is in flight: dimmed in place, and a second press does nothing. */
  pending?: boolean;
  /** Draw the one child (a link) as the button. */
  asChild?: boolean;
  /**
   * The symbol it folds to in a tight pane header: a main action's own
   * (a plus for New). Its words stay its accessible name.
   */
  glyph?: ReactNode;
  /**
   * The word a folded button shows on hover, when its words aren't plain
   * text (a menu's trigger, which carries its chevron). Plain words need
   * none: they are the word.
   */
  glyphWord?: string;
};

/** In a tight header: the glyph alone, a square as tall as the button. */
const BUTTON_GLYPH_SIZE_CLASSES = {
  base: "fr:size-control fr:px-0 fr:[&>svg]:size-icon",
  small: "fr:size-control-small fr:px-0 fr:[&>svg]:size-icon",
} as const satisfies Record<ButtonSize, string>;

export function Button({
  variant = "quiet",
  size = "base",
  unmet,
  pending = false,
  asChild = false,
  glyph,
  glyphWord,
  className,
  children,
  onClick,
  onPointerDown,
  type,
  "aria-describedby": describedBy,
  ...props
}: ButtonProps) {
  const Element = asChild ? Slot : "button";
  const held = Boolean(unmet) || pending;
  const tight = usePaneHeaderFold() === "tight" && !asChild;
  const folded = tight && glyph !== undefined;
  // Folded, the words are the name, and the word on hover unless a reason
  // is showing instead.
  const foldedWord = folded
    ? typeof children === "string"
      ? children
      : glyphWord
    : undefined;
  const reasonId = useId();
  // Whether the word shows. It is ours, not the tooltip's, so a press can
  // open it: a tap in Safari brings no hover and no focus, only a click.
  const [saying, setSaying] = useState(false);
  // Met, then unmet again later: the old press doesn't show the new reason,
  // and a reason met closes. A folded button's own word is shown on hover
  // as an icon button's is, so it closes only when its reason comes or goes.
  const [sayingFor, setSayingFor] = useState(unmet);
  if (sayingFor !== unmet) {
    setSayingFor(unmet);
    if (saying) setSaying(false);
  }
  if (saying && !unmet && !foldedWord) setSaying(false);

  // The tooltip closes on a press; a press on a greyed button is asking for
  // the reason, so that one close is not taken. Only the close the press
  // itself makes, in the same event, is skipped.
  const pressing = useRef(false);
  const sayingChange = (next: boolean) => {
    if (!next && pressing.current) return;
    setSaying(next);
  };
  // One description at a time: while the word shows, the tooltip names
  // itself as the description (Radix's Slot joins the two, which would read
  // the reason twice); while it doesn't, the hidden reason does. A caller's
  // own description takes the reason's place.
  const reason = unmet ? (describedBy ?? reasonId) : describedBy;
  return (
    <>
      <HoverWord
        word={unmet ?? foldedWord}
        open={saying}
        onOpenChange={sayingChange}
        // A button that can be greyed keeps one tree, met or not; one that
        // never can carries no tooltip at all.
        // A button that can fold keeps one tree too, so crossing the fold
        // doesn't drop its focus.
        steady={unmet !== undefined || glyph !== undefined}
      >
        <Element
          type={asChild ? undefined : (type ?? "button")}
          aria-disabled={unmet ? true : undefined}
          // Not only while the word shows, so a screen reader moving by its
          // own cursor or by touch hears the reason too.
          aria-describedby={unmet && saying ? undefined : reason}
          aria-busy={pending ? true : undefined}
          className={cn(
            BUTTON_BASE_CLASS,
            held
              ? BUTTON_HELD_CLASSES[variant]
              : BUTTON_VARIANT_CLASSES[variant],
            // Folded tight, the glyph is the small square, as a tight
            // header's icon buttons are (#7817); a finger still gets 44.
            folded
              ? BUTTON_GLYPH_SIZE_CLASSES.small
              : BUTTON_SIZE_CLASSES[size],
            // `cn` doesn't merge, so the shrink is one or the other.
            tight && !folded ? "fr:min-w-0 fr:shrink" : "fr:shrink-0",
            FOCUS_CLASS,
            REACH_CLASS,
            className,
          )}
          onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
            onPointerDown?.(event);
            if (!unmet) return;
            pressing.current = true;
            queueMicrotask(() => {
              pressing.current = false;
            });
          }}
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            if (held) {
              event.preventDefault();
              if (unmet) setSaying(true);
              return;
            }
            onClick?.(event);
          }}
          {...props}
        >
          {folded ? (
            <>
              {glyph}
              <span className="fr:sr-only">{children}</span>
            </>
          ) : tight && typeof children === "string" ? (
            <span className="fr:min-w-0 fr:truncate">{children}</span>
          ) : (
            children
          )}
        </Element>
      </HoverWord>
      {unmet && !describedBy ? (
        // Hidden, and still read as the description it is named by.
        <span id={reasonId} hidden>
          {unmet}
        </span>
      ) : null}
    </>
  );
}

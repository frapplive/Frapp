"use client";

import { Slot } from "@radix-ui/react-slot";
import {
  useId,
  type ComponentPropsWithRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { cn } from "./cn";
import type { ControlSize } from "./control-size";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { pressAttributes, wordsOf } from "@repo/ui/web/press-name";
import { usePaneHeaderFold } from "./narrow";
import { useOnHouse } from "@repo/ui/web/stands-on";
import { useGreyedReason } from "./use-greyed-reason";

/**
 * A button, sized to its words: never stretched across a pane.
 *
 * - `main`: the one white filled action on a surface.
 * - `accent`: the same in the chapter's colour: what Frapp Intelligence offers
 *   to make, and a bid vote's next step.
 * - `quiet`: everything else that is worded: Cancel, Edit, Send back.
 *   `aria-pressed` holds it in grey while what it opens is open.
 * - `danger`: the confirming press of something that destroys ("Delete",
 *   "Remove"), inside the dialog that asked. Never on a page.
 * - `quietOn`: a quiet button whose thing is on, in the chapter's colour
 *   (the Filter button with filters on).
 * - `quietOk`: a quiet button that already holds a yes, in green (the hours
 *   beside someone marked here).
 * - `quietDanger`: a quiet button in red words, for the press that throws
 *   work away ("Discard") beside the one that keeps it.
 * - `plain`: muted words with no fill, for the quiet way on under a stack of
 *   buttons (sign-in's Have a password?), as the phone's `plain`.
 *
 * A main action is greyed until its requirement is met: pass `unmet` with the
 * reason ("Add a title first"). The button stays focusable, and a press does
 * nothing but show why: the reason shows on hover, on
 * keyboard focus and on a click, as the phone shows it on a tap, and it is
 * the button's description for a screen reader whether or not it shows.
 * `pending` dims it in place while its work is in flight: no spinner, and
 * nothing moves.
 *
 * A pane header's main action passes `glyph`: when the header has folded
 * to its tight form (#7670) the button is that symbol alone, square, its
 * words kept as its name and shown on hover. Without a glyph, a button in a
 * tight header truncates its words rather than run past the pane's edge.
 */
const BUTTON_BASE_CLASS =
  "fr:inline-flex fr:items-center fr:justify-center fr:gap-1.5 fr:rounded-button fr:border fr:font-bold fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default fr:disabled:opacity-disabled";

/**
 * A variant at rest and under the pointer. `cn` doesn't merge, so a button
 * that is held back (greyed or pending) takes its own whole list below
 * instead of these.
 */
const BUTTON_VARIANT_CLASSES = {
  main: "fr:cursor-pointer fr:border-transparent fr:bg-main-button fr:text-on-main-button fr:enabled:hover:bg-main-button-hover fr:enabled:active:bg-main-button-pressed",
  accent:
    "fr:cursor-pointer fr:border-transparent fr:bg-accent-primary fr:text-accent-on-primary fr:enabled:hover:bg-accent-hover",
  quiet:
    "fr:cursor-pointer fr:border-transparent fr:bg-fill-control fr:text-text fr:enabled:hover:bg-fill-control-hover fr:enabled:active:bg-fill-control-pressed fr:data-[state=open]:bg-fill-control-pressed fr:aria-pressed:bg-fill-control-pressed",
  danger:
    "fr:cursor-pointer fr:border-transparent fr:bg-bad fr:text-on-bad fr:enabled:hover:bg-bad-hover fr:enabled:active:bg-bad-pressed",
  quietOn:
    "fr:cursor-pointer fr:border-transparent fr:bg-accent-subtle-bg fr:text-accent-text",
  quietOk:
    "fr:cursor-pointer fr:border-transparent fr:bg-ok-wash fr:text-ok fr:enabled:hover:bg-fill-control-hover",
  quietDanger:
    "fr:cursor-pointer fr:border-transparent fr:bg-fill-control fr:text-bad fr:enabled:hover:bg-fill-control-hover fr:enabled:active:bg-fill-control-pressed",
  plain:
    "fr:cursor-pointer fr:border-transparent fr:bg-transparent fr:text-text-muted fr:enabled:hover:bg-fill-hover fr:enabled:hover:text-text fr:enabled:active:bg-fill-active",
} as const;

/**
 * A variant held back: greyed until its requirement is met, or dimmed while
 * its work is in flight. Dimmed by colour, not by opacity, because the
 * button stays focusable and an opacity would dim its focus ring with it.
 */
const BUTTON_FILLED_HELD_CLASS =
  "fr:cursor-default fr:border-transparent fr:bg-main-button-off fr:text-on-main-button";
const BUTTON_QUIET_HELD_CLASS =
  "fr:cursor-default fr:border-transparent fr:bg-fill-control fr:text-text-faint";

const BUTTON_HELD_CLASSES = {
  main: BUTTON_FILLED_HELD_CLASS,
  danger: BUTTON_FILLED_HELD_CLASS,
  accent: BUTTON_QUIET_HELD_CLASS,
  quiet: BUTTON_QUIET_HELD_CLASS,
  quietOn: BUTTON_QUIET_HELD_CLASS,
  quietOk: BUTTON_QUIET_HELD_CLASS,
  quietDanger: BUTTON_QUIET_HELD_CLASS,
  plain:
    "fr:cursor-default fr:border-transparent fr:bg-transparent fr:text-text-faint",
} as const;

const BUTTON_SIZE_CLASSES = {
  base: "fr:h-control fr:px-4 fr:text-label",
  small: "fr:h-control-small fr:px-3.5 fr:text-label",
  stage: "fr:h-bar-row fr:px-4 fr:text-title",
} as const satisfies Record<ButtonSize, string>;
const BUTTON_SNUG_CLASS = "fr:h-control-small fr:px-2.5 fr:text-label";

/** Over the house (`stands-on`): as tall as the field above it. */
const BUTTON_ON_HOUSE_SIZE_CLASS =
  "fr:h-control-large fr:px-5 fr:text-body fr:[&>svg]:size-icon";
const BUTTON_QUIET_ON_HOUSE_CLASS =
  "fr:border-control-edge fr:bg-on-house-button";
const BUTTON_QUIET_ON_HOUSE_CLASSES = {
  open: cn(
    BUTTON_QUIET_ON_HOUSE_CLASS,
    "fr:cursor-pointer fr:text-text fr:enabled:hover:bg-fill-control-hover fr:enabled:active:bg-fill-control-pressed",
  ),
  held: cn(BUTTON_QUIET_ON_HOUSE_CLASS, "fr:cursor-default fr:text-text-faint"),
} as const;

type ButtonVariant = keyof typeof BUTTON_VARIANT_CLASSES;
/**
 * A button is `base` (36), or `small` (32), or `stage` (56): one of the two or
 * three a page asks its one question with, a vote's.
 */
type ButtonSize = Extract<ControlSize, "base" | "small"> | "stage";

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /**
   * A `small` one with a little less room beside its words: one of a few
   * that share a line in a narrow row, as a vote's three answers do.
   */
  snug?: boolean;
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
  /**
   * The name its presses are recorded under (#8313), when its words are
   * built at runtime and could carry a member's name or a title. Fixed
   * wording needs none: the words are the name (`press-name`).
   */
  track?: string;
};

/** In a tight header: the glyph alone, a square as tall as the button. */
const BUTTON_GLYPH_SIZE_CLASS =
  "fr:size-control-small fr:px-0 fr:text-label fr:[&>svg]:size-icon";

export function Button({
  variant = "quiet",
  size = "base",
  snug = false,
  unmet,
  pending = false,
  asChild = false,
  glyph,
  glyphWord,
  track,
  className,
  children,
  onClick,
  onPointerDown,
  type,
  "aria-describedby": describedBy,
  ...props
}: ButtonProps) {
  const Element = asChild ? Slot : "button";
  const onHouse = useOnHouse();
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
  // Whether the word shows: on a press too (#6972). A folded button's own
  // word is shown on hover as an icon button's is, so it closes only when
  // its reason comes or goes.
  const saying = useGreyedReason(unmet, Boolean(foldedWord));
  // One description at a time: while the word shows, the tooltip names
  // itself as the description (Radix's Slot joins the two, which would read
  // the reason twice); while it doesn't, the hidden reason does. A caller's
  // own description takes the reason's place.
  const reason = unmet ? (describedBy ?? reasonId) : describedBy;
  return (
    <>
      <HoverWord
        word={unmet ?? foldedWord}
        open={saying.open}
        onOpenChange={saying.onOpenChange}
        // A button that can be greyed keeps one tree, met or not; one that
        // never can carries no tooltip at all.
        // A button that can fold keeps one tree too, so crossing the fold
        // doesn't drop its focus.
        steady={unmet !== undefined || glyph !== undefined}
      >
        <Element
          {...pressAttributes(
            track ?? wordsOf(children),
            pending ? "busy" : unmet ? "greyed" : undefined,
          )}
          type={asChild ? undefined : (type ?? "button")}
          aria-disabled={unmet ? true : undefined}
          // Not only while the word shows, so a screen reader moving by its
          // own cursor or by touch hears the reason too.
          aria-describedby={unmet && saying.open ? undefined : reason}
          aria-busy={pending ? true : undefined}
          className={cn(
            BUTTON_BASE_CLASS,
            onHouse && variant === "quiet"
              ? held
                ? BUTTON_QUIET_ON_HOUSE_CLASSES.held
                : BUTTON_QUIET_ON_HOUSE_CLASSES.open
              : held
                ? BUTTON_HELD_CLASSES[variant]
                : BUTTON_VARIANT_CLASSES[variant],
            // Folded tight, the glyph is the small square, as a tight
            // header's icon buttons are (#7817); a finger still gets 44.
            folded
              ? BUTTON_GLYPH_SIZE_CLASS
              : snug
                ? BUTTON_SNUG_CLASS
                : onHouse && size === "base"
                  ? BUTTON_ON_HOUSE_SIZE_CLASS
                  : BUTTON_SIZE_CLASSES[size],
            // `cn` doesn't merge, so the shrink is one or the other.
            tight && !folded ? "fr:min-w-0 fr:shrink" : "fr:shrink-0",
            FOCUS_CLASS,
            REACH_CLASS,
            className,
          )}
          onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
            onPointerDown?.(event);
            saying.pressed();
          }}
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            if (held) {
              event.preventDefault();
              saying.say();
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

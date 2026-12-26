"use client";

import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "./cn";
import type { ControlSize } from "./control-size";
import { FOCUS_CLASS, FOCUS_ON_PAPER_CLASS, REACH_CLASS } from "./focus";
import { HoverWord } from "./hover-word";
import { pressAttributes } from "./press-name";
import { usePaneHeaderFold } from "./narrow";
import { useOnHouse } from "./on-house";

/**
 * A round button that is only a symbol. Its `label` is required: it is the
 * accessible name and the word shown on hover, so no control is a guess. Use it
 * for a symbol everyone reads the same (close, more, search, back); anything
 * else gets a worded Button.
 *
 * `aria-pressed` is the held look for a toggle that is on; an open menu holds
 * it too. Pass `aria-disabled` and not `disabled` for a button that can lose
 * its use while it has the focus (the month's arrows at a limit): it greys,
 * a press does nothing, and the focus stays where it was.
 */
const ICON_BUTTON_CLASS =
  "fr:grid fr:shrink-0 fr:cursor-pointer fr:place-items-center fr:p-0 fr:transition-colors fr:disabled:cursor-default fr:disabled:text-text-off fr:aria-disabled:cursor-default fr:aria-disabled:text-text-off fr:aria-disabled:hover:text-text-off";

const ICON_BUTTON_TONE_CLASSES = {
  plain:
    "fr:text-text-muted fr:hover:text-text fr:data-[state=open]:text-text fr:aria-pressed:text-text",
  /** Its thing is on: the chapter's colour. */
  on: "fr:text-accent-text fr:data-[state=open]:text-text fr:aria-pressed:text-text",
} as const;

/**
 * Bare, the fill showing only under the pointer, or on the quiet button's
 * fill: the round button that sits beside a worded quiet button and must
 * read as its pair (the sidebar's Search beside New, R10ChapterWeb), as the
 * phone's `surface="filled"` does (#8315). Each look carries its own whole
 * list of fills, since `cn` doesn't merge. `paper` is on a sheet of paper, a
 * name card's Close: in ink, with the ring that shows there.
 */
const ICON_BUTTON_SURFACE_CLASSES = {
  bare: "fr:bg-transparent fr:hover:bg-fill-hover fr:active:bg-fill-active fr:disabled:hover:bg-transparent fr:aria-disabled:hover:bg-transparent fr:aria-disabled:active:bg-transparent fr:data-[state=open]:bg-fill-active fr:aria-pressed:bg-fill-active",
  filled:
    "fr:bg-fill-control fr:hover:bg-fill-control-hover fr:active:bg-fill-control-pressed fr:disabled:hover:bg-fill-control fr:aria-disabled:hover:bg-fill-control fr:aria-disabled:active:bg-fill-control fr:data-[state=open]:bg-fill-control-pressed fr:aria-pressed:bg-fill-control-pressed",
  paper:
    "fr:bg-transparent fr:hover:bg-paper-label fr:active:bg-paper-label fr:data-[state=open]:bg-paper-label",
} as const;

/** Over the house (`on-house.ts`): the quiet button's floor and edge, and its height. */
const ICON_BUTTON_ON_HOUSE_CLASS =
  "fr:size-control-large fr:border fr:border-control-edge fr:bg-on-house-button fr:hover:bg-fill-control-hover fr:active:bg-fill-control-pressed fr:data-[state=open]:bg-fill-control-pressed";

/**
 * The button corner, or the corner of a button that sits flush in a rounded
 * box's edge (the composer's plus), concentric with the box (#7599).
 */
const ICON_BUTTON_CORNER_CLASSES = {
  button: "fr:rounded-button",
  flush: "fr:rounded-send",
} as const;

const ICON_BUTTON_SIZE_CLASSES = {
  base: "fr:size-control",
  small: "fr:size-control-small",
} as const satisfies Record<IconButtonSize, string>;

/** An icon button is as tall as a button: `base` (36), or `small` (32). */
type IconButtonSize = Extract<ControlSize, "base" | "small">;

/** One recipe for both the button and the link, so the two never drift. */
const iconButtonClass = (
  size: IconButtonSize,
  tone: keyof typeof ICON_BUTTON_TONE_CLASSES,
  surface: keyof typeof ICON_BUTTON_SURFACE_CLASSES,
  corner: keyof typeof ICON_BUTTON_CORNER_CLASSES = "button",
  onHouse = false,
): string =>
  cn(
    ICON_BUTTON_CLASS,
    ICON_BUTTON_CORNER_CLASSES[corner],
    surface === "paper"
      ? "fr:text-paper-ink-muted fr:hover:text-paper-ink"
      : ICON_BUTTON_TONE_CLASSES[tone],
    onHouse
      ? ICON_BUTTON_ON_HOUSE_CLASS
      : cn(
          "fr:border-0",
          ICON_BUTTON_SIZE_CLASSES[size],
          ICON_BUTTON_SURFACE_CLASSES[surface],
        ),
    surface === "paper" ? FOCUS_ON_PAPER_CLASS : FOCUS_CLASS,
    REACH_CLASS,
    "fr:[&>svg]:size-icon",
  );

export type IconButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "aria-label"
> & {
  /**
   * What it does and to what, its accessible name: "Close", "More for
   * Calendar". A screen reader hears it whole, so a list's buttons stay
   * apart.
   */
  label: string;
  /**
   * The word on hover, when `label` names its thing too: "More" for "More
   * for Calendar". The pointer is already on the thing, and a hover word is
   * two to four words (`frapp-ui.md` § HoverWord). Left out, the label.
   */
  word?: string;
  /** Which side its word shows on: `top` where a press sits right under it. */
  wordSide?: "top" | "bottom";
  size?: IconButtonSize;
  tone?: keyof typeof ICON_BUTTON_TONE_CLASSES;
  /** Don't show the word on hover: for a control whose word is beside it. */
  quietLabel?: boolean;
  /**
   * Its recorded name (#8313) when `word` and `label` are built at runtime.
   * Left out, the hover word, else the label.
   */
  track?: string;
  surface?: keyof typeof ICON_BUTTON_SURFACE_CLASSES;
  /** `flush` for a button in a rounded box's corner, concentric with it. */
  corner?: keyof typeof ICON_BUTTON_CORNER_CLASSES;
};

export function IconButton({
  label,
  word,
  wordSide,
  track,
  size = "base",
  tone = "plain",
  quietLabel = false,
  surface = "bare",
  corner = "button",
  className,
  type,
  children,
  ...props
}: IconButtonProps) {
  // In a header folded tight the controls are the small square, so the
  // title keeps its letters beside them (#7817); a finger still gets 44
  // from the reach.
  const drawn = usePaneHeaderFold() === "tight" ? "small" : size;
  // The small one stands inside something else there (a toast's Dismiss).
  const onHouse = useOnHouse() && size === "base";
  return (
    <HoverWord word={quietLabel ? null : (word ?? label)} side={wordSide}>
      <button
        {...pressAttributes(track ?? word ?? label)}
        type={type ?? "button"}
        aria-label={label}
        // Read by a folding pane header, which never hides a control that
        // is on behind its "..." without saying so (#6763).
        data-tone={tone === "on" ? "on" : undefined}
        className={cn(
          iconButtonClass(drawn, tone, surface, corner, onHouse),
          className,
        )}
        {...props}
      >
        {children}
      </button>
    </HoverWord>
  );
}

/**
 * An icon button that is a link: the photo viewer's Download, whose signed
 * URL the server sends as an attachment, so following it saves the file. It
 * reads and behaves as an `IconButton`, with the same required `label`.
 */
export function IconLink({
  label,
  word,
  track,
  href,
  download,
  children,
}: {
  label: string;
  /** The word on hover, when `label` names its thing too (`IconButton`). */
  word?: string;
  /** Its recorded name when its words are built at runtime (`press-name.ts`). */
  track?: string;
  href: string;
  /** The name the saved file takes, where the browser honours it. */
  download?: string;
  children: ReactNode;
}) {
  return (
    <HoverWord word={word ?? label}>
      <a
        {...pressAttributes(track ?? word ?? label)}
        href={href}
        target="_blank"
        rel="noreferrer"
        download={download ?? true}
        aria-label={label}
        className={iconButtonClass("base", "plain", "bare")}
      >
        {children}
      </a>
    </HoverWord>
  );
}

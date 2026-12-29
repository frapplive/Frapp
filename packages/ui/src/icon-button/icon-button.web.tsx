"use client";

import type { ComponentPropsWithRef } from "react";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { usePaneHeaderFold } from "../pane-fold/pane-fold.web";
import { pressAttributes } from "../press-name/press-name.web";
import {
  PLATE_FOCUS_CLASSES,
  useOnHouse,
  useOnPlate,
} from "../stands-on/stands-on.web";
import { Symbol } from "../symbol/symbol.web";
import type { IconButtonLook } from "./icon-button.look";
import {
  iconButtonPicks,
  type IconButtonProps as Said,
  type IconButtonSize,
  standsOn,
} from "./icon-button.model";

const uiClass = webLook<IconButtonLook>("icon-button");

const PLACE_CLASS = `fr:inline-flex fr:shrink-0 fr:cursor-pointer fr:transition-colors fr:disabled:cursor-default fr:aria-disabled:cursor-default fr:[&>svg]:size-icon ${REACH_CLASS}`;

type Drawn = Pick<Said, "surface" | "tone"> & {
  /** Left out, 36. */
  size?: IconButtonSize;
  /** `flush` in a rounded box's corner, which its own then follows. */
  corner?: "flush";
};

/** What the button and the link both wear. */
const useDrawnClass = (
  { surface: said, tone, size = "base", corner }: Drawn,
  off = false,
) => {
  const side = useOnPlate();
  const surface = said ?? standsOn(side);
  const tight = usePaneHeaderFold() === "tight";
  // A small one there stands inside something else (a toast's Dismiss).
  const onHouse = useOnHouse() && size === "base";
  // In a header folded tight the controls are the small square, so the title
  // keeps its letters beside them (#7817); a finger still gets 44.
  const step = tight ? "small" : onHouse ? "large" : size;
  const { rest, live } = iconButtonPicks({ surface, tone }, { off, onHouse });
  return uiClass(
    "frame",
    { ...rest, ...live, size: step === "base" ? undefined : step, corner },
    `${PLACE_CLASS} ${side ? PLATE_FOCUS_CLASSES[side] : FOCUS_CLASS}`,
  );
};

type Worded = {
  /**
   * The word on hover, when `label` names its thing too: "More" for "More for
   * Calendar". The pointer is already on the thing.
   */
  word?: string;
};

export type IconButtonProps = Said &
  Drawn &
  Worded & {
    /** Which side its word shows on: `top` where a press sits right under it. */
    wordSide?: "top" | "bottom";
    /** No word on hover: for one whose word is beside it. */
    quietLabel?: boolean;
  } & Omit<
    ComponentPropsWithRef<"button">,
    "aria-label" | "children" | "className"
  >;

/**
 * Its label is the word shown on hover, so no control is a guess.
 * `aria-pressed` holds the look of one that is on, as an open menu does. Pass
 * `aria-disabled` and not `disabled` for one that can lose its use while it
 * has the focus (the month's arrows at a limit): it greys, a press does
 * nothing, and the focus stays.
 */
export function IconButton({
  symbol,
  given,
  children,
  label,
  word,
  wordSide,
  track,
  size,
  tone,
  quietLabel = false,
  surface,
  corner,
  type,
  ...props
}: IconButtonProps) {
  const off = Boolean(props.disabled) || Boolean(props["aria-disabled"]);
  const className = useDrawnClass({ surface, tone, size, corner }, off);
  return (
    <HoverWord word={quietLabel ? null : (word ?? label)} side={wordSide}>
      <button
        {...pressAttributes(track ?? word ?? label)}
        type={type ?? "button"}
        aria-label={label}
        // Read by a folding pane header, which never hides a control that
        // is on behind its "..." without saying so (#6763).
        data-tone={tone === "on" ? "on" : undefined}
        className={className}
        {...props}
      >
        {symbol ? <Symbol name={symbol} filled={given} size="regular" /> : null}
        {children}
      </button>
    </HoverWord>
  );
}

/**
 * An icon button that is a link: the photo viewer's Download, whose signed
 * address the server sends as an attachment, so following it saves the file.
 */
export function IconLink({
  symbol,
  label,
  word,
  track,
  href,
  download,
}: Pick<Said, "symbol" | "label" | "track"> &
  Worded & {
    href: string;
    /** The name the saved file takes, where the browser honors it. */
    download?: string;
  }) {
  const className = useDrawnClass({});
  return (
    <HoverWord word={word ?? label}>
      <a
        {...pressAttributes(track ?? word ?? label)}
        href={href}
        target="_blank"
        rel="noreferrer"
        download={download ?? true}
        aria-label={label}
        className={className}
      >
        {symbol ? <Symbol name={symbol} size="regular" /> : null}
      </a>
    </HoverWord>
  );
}

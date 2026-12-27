"use client";

import { type ComponentPropsWithRef, useId } from "react";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { useGreyedReason } from "../greyed-reason/greyed-reason.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { LinkButtonLook } from "./link-button.look";
import { linkPicks, type LinkButtonProps as Said } from "./link-button.model";

const uiClass = webLook<LinkButtonLook>("link-button");

const PLACE_CLASS = `fr:inline-flex fr:text-left ${FOCUS_CLASS} ${REACH_CLASS}`;

/**
 * What a link to a page of its own wears ("All classes"), for the app's own
 * `Link`: quiet, with a row's arrow, as a `LinkButton` that `opens`.
 */
export function pageLink(label: string) {
  const { rest, live } = linkPicks({ opens: true });
  return {
    className: uiClass(
      "frame",
      { ...rest, ...live },
      `${PLACE_CLASS} fr:no-underline`,
    ),
    children: (
      <>
        <span className={uiClass("label")}>{label}</span>
        <Symbol name="open" size="small" />
      </>
    ),
  };
}

/**
 * A worded action with no box. `unmet` greys it and says why on hover, on
 * focus and on a press, as a `Button`'s does.
 */
export function LinkButton({
  label,
  symbol,
  size,
  tone,
  opens = false,
  disabled = false,
  unmet,
  track = label,
  onClick,
  onPointerDown,
  ...rest
}: Said &
  Omit<
    ComponentPropsWithRef<"button">,
    keyof Said | "children" | "className"
  >) {
  const reasonId = useId();
  const saying = useGreyedReason(unmet);
  const { off, rest: worn, live } = linkPicks({ tone, opens, disabled, unmet });
  const text = size === "meta" ? ({ size } as const) : {};
  return (
    <>
      <HoverWord
        word={unmet}
        open={saying.open}
        onOpenChange={saying.onOpenChange}
        steady={unmet !== undefined}
      >
        <button
          {...pressAttributes(track, unmet ? "greyed" : undefined)}
          type="button"
          disabled={disabled}
          aria-disabled={unmet ? true : undefined}
          aria-describedby={unmet && !saying.open ? reasonId : undefined}
          className={uiClass(
            "frame",
            { ...worn, ...live },
            off ? PLACE_CLASS : `${PLACE_CLASS} fr:cursor-pointer`,
          )}
          onPointerDown={(event) => {
            onPointerDown?.(event);
            saying.pressed();
          }}
          onClick={(event) => {
            if (unmet) {
              event.preventDefault();
              saying.say();
              return;
            }
            onClick?.(event);
          }}
          {...rest}
        >
          {symbol ? <Symbol name={symbol} size="small" /> : null}
          <span className={uiClass("label", text)}>{label}</span>
          {opens ? <Symbol name="open" size="small" /> : null}
        </button>
      </HoverWord>
      {unmet ? (
        // Hidden, and still read as the description it is named by.
        <span id={reasonId} hidden>
          {unmet}
        </span>
      ) : null}
    </>
  );
}

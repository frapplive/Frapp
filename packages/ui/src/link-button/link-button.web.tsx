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
import { Link } from "../page-move/page-move.web";

const uiClass = webLook<LinkButtonLook>("link-button");

const PLACE_CLASS = `fr:inline-flex fr:text-left ${FOCUS_CLASS} ${REACH_CLASS}`;

/** The same words where they go to an address: "All classes", "Open event". */
export function WordLink({
  label,
  opens = false,
  track = label,
  href,
}: Pick<Said, "label" | "opens" | "track"> & { href: string }) {
  const { rest, live } = linkPicks({ opens });
  return (
    <Link
      {...pressAttributes(track)}
      href={href}
      className={uiClass("frame", { ...rest, ...live }, PLACE_CLASS)}
    >
      <span className={uiClass("label")}>{label}</span>
      {opens ? <Symbol name="open" size="small" /> : null}
    </Link>
  );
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
  underlined,
  disabled = false,
  pending = false,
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
  const {
    off,
    rest: worn,
    live,
  } = linkPicks({
    tone,
    opens,
    underlined,
    disabled,
    pending,
    unmet,
  });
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
          {...pressAttributes(
            track,
            unmet ? "greyed" : pending ? "busy" : undefined,
          )}
          type="button"
          disabled={disabled || pending}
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

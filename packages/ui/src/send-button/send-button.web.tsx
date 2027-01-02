"use client";

import { useId } from "react";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { useGreyedReason } from "../greyed-reason/greyed-reason.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { SendButtonLook } from "./send-button.look";
import { type SendButtonProps, sendSymbol } from "./send-button.model";

const uiClass = webLook<SendButtonLook>("send-button");

/**
 * Send. While it can't, it is grey, with its reason on hover, on focus and on
 * a tap. It is `aria-disabled` and not `disabled`, so it keeps the focus, and
 * a press still reaches `onClick`, so its owner can say more.
 */
export function SendButton({
  label,
  track = label,
  ready = true,
  why = null,
  whyShown = false,
  glyph = "send",
  onClick,
}: SendButtonProps & {
  /**
   * The reason already shows over the box: the hover doesn't say it twice,
   * and a screen reader still hears it.
   */
  whyShown?: boolean;
  onClick: () => void;
}) {
  const whyId = useId();
  const word = whyShown ? null : why;
  const saying = useGreyedReason(word);
  const symbol = sendSymbol(glyph);
  const picks = ready
    ? ({ hover: "main", press: "main" } as const)
    : ({ held: "off" } as const);
  const cursorClass = ready ? "fr:cursor-pointer" : "fr:cursor-default";
  return (
    <>
      <HoverWord
        word={word}
        open={saying.open}
        onOpenChange={saying.onOpenChange}
        steady
      >
        <button
          {...pressAttributes(track, ready ? undefined : "greyed")}
          type="button"
          aria-label={label}
          aria-disabled={!ready}
          // While the word shows, the tooltip describes it: with both, a
          // screen reader would read the reason twice.
          aria-describedby={why && !saying.open ? whyId : undefined}
          onPointerDown={saying.pressed}
          // The caret stays in the box, ready for the next message.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (!ready) saying.say();
            onClick();
          }}
          className={uiClass(
            "frame",
            picks,
            `fr:shrink-0 ${cursorClass} ${REACH_CLASS} ${FOCUS_CLASS}`,
          )}
        >
          {symbol ? (
            <Symbol name={symbol} size="small" />
          ) : (
            <span aria-hidden="true" className={uiClass("stop")} />
          )}
        </button>
      </HoverWord>
      {why ? (
        <span id={whyId} hidden>
          {why}
        </span>
      ) : null}
    </>
  );
}

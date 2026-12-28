"use client";

import { replyElbow } from "@repo/theme/tokens";
import { EmojiText } from "../emoji/emoji.web";
import { Face } from "../face/face.web";
import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import type { ReplyQuoteLook } from "./reply-quote.look";
import {
  type ReplyLineProps,
  type ReplyQuoteProps,
  replyQuoteSays,
} from "./reply-quote.model";

const uiClass = webLook<ReplyQuoteLook>("reply-quote");

const FRAME_CLASS = "fr:mb-0.5";
/**
 * A finger reaches it across 44, all of it upward: under it is the sender's
 * name or their bubble, which answer a press of their own.
 */
const REACH_UP_CLASS =
  "fr:relative fr:before:absolute fr:before:inset-x-0 fr:before:bottom-0 fr:pointer-coarse:before:h-touch";
const PRESS_CLASS = `fr:cursor-pointer fr:text-left ${REACH_UP_CLASS} ${FOCUS_CLASS}`;
const QUIET_CLASS = "fr:truncate fr:italic";

/**
 * Cozy's and Compact's quote of the message a reply answers (#8205; Paul,
 * 2026-12-17, after Discord's): over the whole row, with a line from the
 * row's face, or in Compact from the words' edge, up into it, so it never
 * reads as a stray line under the message above.
 */
export function ReplyLine({
  from,
  to,
  ...props
}: ReplyQuoteProps & ReplyLineProps) {
  return (
    <div
      className={uiClass("frame", { as: "line" }, FRAME_CLASS)}
      style={{ paddingLeft: to }}
    >
      <span
        aria-hidden="true"
        className={uiClass("elbow")}
        style={replyElbow(from, to)}
      />
      <Quote as="line" {...props} />
    </div>
  );
}

/**
 * Bubbles', where a run has no face at its top to draw a line from: a faint
 * bubble of its own over the reply's, on the speaker's side.
 */
export function ReplyBubble(props: ReplyQuoteProps) {
  return (
    <div className={uiClass("frame", { as: "bubble" }, FRAME_CLASS)}>
      <Quote as="bubble" {...props} />
    </div>
  );
}

function Quote({
  as,
  quote,
  onOpen,
}: ReplyQuoteProps & { as: "line" | "bubble" }) {
  const { author } = quote;
  const inside = (
    <>
      {author ? (
        <>
          <Face
            size="tiny"
            name={author.name}
            src={author.src}
            tint={author.tint}
          />
          <span
            className={uiClass("name", {}, "fr:truncate")}
            style={author.roleColor ? { color: author.roleColor } : undefined}
          >
            <EmojiText text={author.name} />
          </span>
        </>
      ) : null}
      <span
        className={
          quote.quiet
            ? uiClass("line", { quiet: "pane" }, QUIET_CLASS)
            : uiClass("line", {}, "fr:truncate")
        }
      >
        <EmojiText text={quote.text} />
      </span>
    </>
  );
  if (!onOpen || !quote.opens) {
    return <div className={uiClass("quote", { as })}>{inside}</div>;
  }
  return (
    <button
      type="button"
      aria-label={replyQuoteSays(quote)}
      onClick={onOpen}
      className={uiClass(
        "quote",
        { as, hover: "text", press: "down" },
        PRESS_CLASS,
      )}
    >
      {inside}
    </button>
  );
}

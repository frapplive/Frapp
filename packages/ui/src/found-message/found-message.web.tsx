"use client";

import { formatDay, formatTimestampFull } from "@repo/formatting";
import { EmojiText } from "../emoji/emoji.web";
import { Face } from "../face/face.web";
import { FOCUS_CLASS } from "../focus/focus.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { LitWords } from "../lit/lit.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { FoundMessageLook } from "./found-message.look";
import {
  FOUND_MESSAGE_TRACK,
  type FoundMessageProps,
} from "./found-message.model";

const uiClass = webLook<FoundMessageLook>("found-message");
const PRESS_CLASS = `fr:cursor-pointer fr:text-left ${FOCUS_CLASS}`;

/** A message a search found. The pointer over its day says the time too. */
export function FoundMessage({
  hit,
  words,
  onClick,
}: FoundMessageProps & { onClick: () => void }) {
  return (
    <button
      {...pressAttributes(FOUND_MESSAGE_TRACK)}
      type="button"
      onClick={onClick}
      className={uiClass("frame", { hover: "fill" }, PRESS_CLASS)}
    >
      <span className="fr:mt-0.5">
        <Face
          name={hit.author}
          src={hit.avatar}
          tint={hit.tint}
          size="medium"
        />
      </span>
      <span className={uiClass("main")}>
        <span className={uiClass("head", {}, "fr:items-baseline")}>
          <span className={uiClass("author", {}, "fr:truncate")}>
            <EmojiText text={hit.author} />
          </span>
          <HoverWord
            word={formatTimestampFull(hit.createdAt) ?? undefined}
            verbatim
          >
            <time dateTime={hit.createdAt} className={uiClass("day")}>
              {formatDay(hit.createdAt)}
            </time>
          </HoverWord>
        </span>
        {hit.place ? (
          <span className={uiClass("place", {}, "fr:truncate")}>
            <EmojiText text={hit.place} />
          </span>
        ) : null}
        <span
          className={uiClass("words", {}, "fr:line-clamp-3 fr:break-words")}
        >
          <LitWords text={hit.text} words={words} />
        </span>
      </span>
    </button>
  );
}

"use client";

import { ChapterTag } from "../chapter-tag/chapter-tag.web";
import { EmojiText } from "../emoji/emoji.web";
import { NameFlair } from "../flair/flair.web";
import { FOCUS_CLASS } from "../focus/focus.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { MessageMarks } from "../message-words/message-words.web";
import type { BylineLook } from "./byline.look";
import type { BylineProps, SenderNameProps } from "./byline.model";

const uiClass = webLook<BylineLook>("byline");
/** What doesn't fit beside a long name wraps under it; the name isn't cut. */
const ROW_CLASS = "fr:items-baseline";
const NAME_CLASS = "fr:truncate";
const PRESS_CLASS = `${NAME_CLASS} fr:cursor-pointer fr:text-left ${FOCUS_CLASS}`;

type Opens = { onOpen?: (at: HTMLElement) => void };
type Sent = {
  /** When it was sent, as a machine reads it. */
  sentAt: string;
  /** The whole of when, for the pointer. */
  sentOn?: string | null;
};

function Name({
  name,
  tint,
  tag,
  flair,
  onOpen,
  place,
}: SenderNameProps & Opens & { place?: "lead" }) {
  const drawn = {
    "data-slot": "author-name",
    style: tint ? { color: tint } : undefined,
    children: <EmojiText text={name} />,
  };
  return (
    <>
      {onOpen ? (
        <button
          type="button"
          onClick={(event) => onOpen(event.currentTarget)}
          className={uiClass("name", { place, hover: "line" }, PRESS_CLASS)}
          {...drawn}
        />
      ) : (
        <span className={uiClass("name", { place }, NAME_CLASS)} {...drawn} />
      )}
      {tag ? <ChapterTag {...tag} /> : null}
      {flair ? <NameFlair {...flair} /> : null}
    </>
  );
}

/** The sender's name where it leads the words themselves. */
export function LeadName(props: SenderNameProps & Opens) {
  return (
    <span className="fr:flex fr:flex-wrap fr:items-baseline fr:gap-x-1.5">
      <Name {...props} place="lead" />
    </span>
  );
}

/** When it was sent. `gutter` is the clock in a row's left margin. */
export function SentTime({
  time,
  sentAt,
  sentOn,
  gutter = false,
}: Sent & { time: string; gutter?: boolean }) {
  return (
    <HoverWord word={sentOn} verbatim>
      <time
        dateTime={sentAt}
        className={uiClass("time", { place: gutter ? "gutter" : undefined })}
      >
        {time}
      </time>
    </HoverWord>
  );
}

/**
 * Who sent it and when, over a message. The viewer's own shows the time alone;
 * a screen reader still hears whose it is.
 */
export function Byline({
  own = false,
  time,
  flag,
  sentAt,
  sentOn,
  ...who
}: BylineProps & Opens & Sent) {
  return (
    <div
      className={uiClass("row", { side: own ? "own" : undefined }, ROW_CLASS)}
    >
      {own ? (
        <span className="fr:sr-only" data-slot="author-name">
          {who.name}
        </span>
      ) : (
        <Name {...who} />
      )}
      <SentTime time={time} sentAt={sentAt} sentOn={sentOn} />
      {flag ? <MessageMarks marks={[flag]} under /> : null}
    </div>
  );
}

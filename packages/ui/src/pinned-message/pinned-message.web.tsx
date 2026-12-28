"use client";

import type { MouseEvent } from "react";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { SentTime } from "../byline/byline.web";
import { EmojiText } from "../emoji/emoji.web";
import { Face } from "../face/face.web";
import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import { MoreMenu } from "../menu/menu.web";
import { Symbol } from "../symbol/symbol.web";
import type { PinnedMessageLook } from "./pinned-message.look";
import { pinMenu, type PinnedMessageProps } from "./pinned-message.model";

const uiClass = webLook<PinnedMessageLook>("pinned-message");

/**
 * One pin. Whoever can't unpin it goes to its message by a press anywhere on
 * it, or by the arrow at its end.
 */
export function PinnedMessage({
  author,
  day,
  sentAt,
  sentOn,
  pinned,
  children,
  onGo,
  onUnpin,
}: PinnedMessageProps & {
  /** When it was written, as a machine reads it. */
  sentAt: string;
  /** The whole of when, for the pointer. */
  sentOn: string | null;
}) {
  const press = (event: MouseEvent) => {
    const pressed = event.target as HTMLElement;
    // A link, a file or a chip inside it does its own thing, and a photo of
    // its open in the viewer isn't on it, though its presses bubble here.
    if (!event.currentTarget.contains(pressed)) return;
    if (!pressed.closest("a, button")) onGo();
  };
  return (
    <article
      onClick={onUnpin ? undefined : press}
      className={
        onUnpin
          ? uiClass("frame")
          : uiClass(
              "frame",
              { hover: "fill", press: "down" },
              "fr:cursor-pointer",
            )
      }
    >
      <header className={uiClass("head")}>
        <Face {...author} size="small" />
        <span className={uiClass("sent")}>
          <span className={uiClass("author", {}, "fr:truncate")}>
            <EmojiText text={author.name} />
          </span>
          {day ? <SentTime time={day} sentAt={sentAt} sentOn={sentOn} /> : null}
        </span>
        {onUnpin ? (
          <MoreMenu size="small" {...pinMenu(author.name, onGo, onUnpin)} />
        ) : (
          <IconButton
            symbol="goTo"
            size="small"
            label={SIDE_PANE_WORDS.goToPinOf(author.name)}
            word={SIDE_PANE_WORDS.goToPin}
            onClick={onGo}
          />
        )}
      </header>
      <div className={uiClass("words")}>{children}</div>
      {pinned ? (
        <p className={uiClass("foot")}>
          <Symbol name="pin" size="small" />
          <span className={uiClass("by")}>
            <EmojiText text={pinned} />
          </span>
        </p>
      ) : null}
    </article>
  );
}

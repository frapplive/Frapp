"use client";

import { composerAnatomy } from "@repo/theme/tokens";
import { EmojiText } from "../emoji/emoji.web";
import { Face } from "../face/face.web";
import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import type { ComposerQuoteLook } from "./composer-quote.look";
import type { ComposerQuoteProps } from "./composer-quote.model";

const uiClass = webLook<ComposerQuoteLook>("composer-quote");

/**
 * The message being replied to, changed or forwarded, or the answer being
 * posted, inside the message box over the words (Paul, 2026-12-22, #8755;
 * after Telegram's, X's and Luma's). Its remove stands over Send.
 */
export function ComposerQuote({
  quote,
  notes,
  waits,
  onRemove,
}: ComposerQuoteProps) {
  const { author, name, line } = quote;
  return (
    <div className={uiClass("frame", { on: "box" })}>
      <div className={uiClass("says")}>
        <div className={uiClass("top")}>
          <span className={uiClass("lead")}>{quote.lead}</span>
          {author && name !== null ? (
            <Face
              size="tiny"
              name={name}
              src={typeof author.src === "string" ? author.src : null}
              tint={author.tint}
            />
          ) : null}
          {name !== null ? (
            <span
              className={uiClass("name", {}, "fr:truncate")}
              style={
                author?.roleColor ? { color: author.roleColor } : undefined
              }
            >
              <EmojiText text={name} />
            </span>
          ) : null}
        </div>
        {line !== null ? (
          <p className={uiClass("line", {}, "fr:truncate")}>
            <EmojiText text={line} />
          </p>
        ) : null}
        {notes.map((note) => (
          <p key={note} className={uiClass("note")}>
            {note}
          </p>
        ))}
      </div>
      <IconButton
        symbol={composerAnatomy.glyph.remove}
        label={quote.remove}
        // Fixed wording (`composerQuote`), so each kind is recorded as itself.
        track={quote.remove}
        // Send is right under it.
        wordSide="top"
        aria-disabled={waits || undefined}
        onClick={waits ? undefined : onRemove}
      />
    </div>
  );
}

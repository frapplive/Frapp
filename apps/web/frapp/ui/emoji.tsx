"use client";

import { Fragment, useState } from "react";
import { emojiImagePath, splitEmoji } from "@repo/chat-core/emoji-image";

/**
 * One emoji, drawn as Google's Noto image from Frapp's own server, so it
 * looks the same on every device (#6735). Sized in em, it draws at its
 * text's size in a message, a title or a chip.
 *
 * The emoji's own characters stay underneath, see-through: a selection
 * copies the real emoji and a screen reader reads it, as it does in Slack.
 * An image that can't load (an emoji newer than the set, or no connection)
 * leaves the system's own glyph in its place.
 */
// The image stands in the line after the characters and is pulled back over
// them. Laid over the box instead (`absolute`), a sliver of it showed past the
// ellipsis of a line cut short, which hides what is in the line but not a
// layer over it (#8755); in a grid, a copy put each emoji on a line of its own.
const BOX_CLASS =
  "fr:inline-block fr:size-emoji fr:overflow-hidden fr:text-left fr:align-text-bottom fr:leading-none fr:whitespace-nowrap";
const UNDER_CLASS =
  "fr:inline-block fr:size-full fr:text-center fr:align-top fr:text-transparent";
const IMAGE_CLASS =
  "fr:pointer-events-none fr:-ml-emoji fr:inline-block fr:size-full fr:align-top fr:select-none";

export function Emoji({ emoji }: { emoji: string }) {
  // Which emoji failed, not whether: a row that is reused for another emoji
  // (an edited message) tries that one's image afresh.
  const [failedFor, setFailedFor] = useState<string | null>(null);
  if (failedFor === emoji) return <>{emoji}</>;
  return (
    <span className={BOX_CLASS} data-emoji="">
      <span className={UNDER_CLASS}>{emoji}</span>
      {/* A fixed file the app serves itself: no optimizer in front of it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={emojiImagePath(emoji)}
        alt=""
        aria-hidden="true"
        draggable={false}
        loading="lazy"
        decoding="async"
        className={IMAGE_CLASS}
        onError={() => setFailedFor(emoji)}
      />
    </span>
  );
}

/** Text with each emoji in it drawn as its image (`splitEmoji`). */
export function EmojiText({ text }: { text: string }) {
  const parts = splitEmoji(text);
  if (!parts.some((part) => part.kind === "emoji")) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        part.kind === "text" ? (
          <Fragment key={index}>{part.text}</Fragment>
        ) : (
          <Emoji key={index} emoji={part.emoji} />
        ),
      )}
    </>
  );
}

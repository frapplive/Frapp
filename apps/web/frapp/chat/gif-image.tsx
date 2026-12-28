"use client";

import type { ChatMessage } from "@repo/chat-core/types";
import { useAutoplayGifs } from "@repo/hooks";
import { GifStill, useGifHover } from "@repo/ui/web/gif-still";
import { MessageGif, wholeBox } from "@repo/ui/web/message-files";

/**
 * A GIF message's GIF (#4631). It plays on sight unless Play GIFs
 * automatically is off (`useAutoplayGifs`); then it holds its first frame
 * under a "GIF" mark and plays while hovered or focused, or from a tap
 * until the next one (#6817), as the phone's row holds it still until a
 * tap.
 */
export function MessageGifImage({
  gif,
  own,
  sending,
}: {
  gif: NonNullable<ChatMessage["gif"]>;
  /** Still on its way. */
  sending?: boolean;
  /** The viewer's own bubble: on the right. */
  own?: boolean;
}) {
  const still = !useAutoplayGifs();
  const { playing, on, toggle } = useGifHover();
  const { url, title } = gif;
  const { width, height } = wholeBox(gif);
  return (
    <MessageGif
      edges={gif}
      title={title}
      own={own}
      sending={sending}
      still={still}
      playing={playing}
      on={on}
      onToggle={toggle}
    >
      {still ? (
        <GifStill
          url={url}
          width={width}
          height={height}
          playing={playing}
          className="fr:block fr:size-full"
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- a GIF provider's URL; Next's image optimiser doesn't take animated GIFs.
        <img
          src={url}
          alt={title}
          width={width}
          height={height}
          className="fr:block fr:size-full"
        />
      )}
    </MessageGif>
  );
}

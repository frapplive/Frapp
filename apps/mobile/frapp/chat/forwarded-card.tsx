import { useMemo, type ReactNode } from "react";
import {
  FORWARDED_LABEL,
  FORWARDED_ORIGINAL_DELETED,
  forwardedAttachmentLabel,
} from "@repo/chat-core/forwarded";
import type { ForwardedFrom } from "@repo/chat-core/types";
import { formatMessageTime } from "@repo/formatting";
import type { ForwardedFacts } from "@repo/hooks/chat-row-facts";
import { ForwardedCard as Forwarded } from "@repo/ui/phone/forwarded-card";
import { MessageWords } from "@repo/ui/phone/message-words";
import { MessageBody, parseMessageBody } from "./message-body";

export type { ForwardedFacts };

const NO_CHIPS = () => false;

/**
 * A forwarded message's card on the phone (#4864, `spec/behavior/chat/
 * README.md` § Forward), web's `ForwardedCard` in the new look and the port
 * of today's: "Forwarded", who wrote the original and when, the channel it
 * came from, its words and how many files it carried, as one raised block
 * with a rule on its left. A copy whose original was deleted says so; one
 * the viewer's block list hides says only that.
 */
export function ForwardedCard({
  forwarded,
  facts,
  gif,
}: {
  forwarded: ForwardedFrom;
  facts: ForwardedFacts;
  /** Draws the original's GIF, as the row draws its own. */
  gif: (gif: NonNullable<ForwardedFrom["gif"]>) => ReactNode;
}) {
  const placeholder = forwarded.deleted
    ? FORWARDED_ORIGINAL_DELETED
    : facts.hidden;
  const content = forwarded.content;
  const words = useMemo(
    () => (content.trim() ? parseMessageBody(content, NO_CHIPS) : null),
    [content],
  );
  return (
    <Forwarded
      type={FORWARDED_LABEL}
      author={facts.author}
      when={formatMessageTime(forwarded.created_at)}
      channel={facts.channel}
      instead={placeholder}
      files={forwardedAttachmentLabel(forwarded.attachment_count)}
    >
      {words && !words.empty ? (
        <MessageWords>
          <MessageBody parsed={words} />
        </MessageWords>
      ) : null}
      {forwarded.gif ? gif(forwarded.gif) : null}
    </Forwarded>
  );
}

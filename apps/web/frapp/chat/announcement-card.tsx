"use client";

import { MORE_CARD_WORDS } from "@repo/validation";

import type { ChatMessage } from "@repo/chat-core/types";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { ChatCard } from "@repo/ui/web/chat-card";
import { CardType } from "../ui/message-card";
import { MessageBody } from "./message-body";

/**
 * An announcement posted in a conversation (#7590): Announcement, then its
 * words (`readAnnouncementBody`: the message's `content` first, which is what
 * the push and the channel preview showed), drawn through the message
 * markdown a plain message uses, so its links, mentions and emphasis read as
 * they would anywhere in chat. A token that pinged nobody stays plain text.
 */
export function AnnouncementCard({
  message,
  body,
}: {
  message: ChatMessage;
  body: string;
}) {
  const chips = useMentionChips(message);
  return (
    <ChatCard>
      <CardType>{MORE_CARD_WORDS.announcement}</CardType>
      <div className="fr:mt-1 fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
        <MessageBody content={body} chips={chips} />
      </div>
    </ChatCard>
  );
}

import { MORE_CARD_WORDS } from "@repo/validation";
import { useMemo } from "react";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMentionChips } from "@repo/hooks/mention-chips";
import { CardShell, CardType } from "../ui/message-card";
import { MessageBody, parseMessageBody } from "./message-body";

/**
 * An announcement in a conversation (`kind: "announcement"`, #3383), today's
 * phone card in the new look (R6Cards): the `/announce` words under the
 * card's type line. The words are `readAnnouncementBody`
 * (`@repo/chat-core/cards`), which prefers the message's `content` (what the
 * push and the channel's preview showed) over `payload.body`, drawn as any
 * message's words are (`MessageBody`), so its links, mentions and emphasis
 * read as they would in a message.
 */
export function AnnouncementCard({
  message,
  body,
}: {
  message: ChatMessage;
  body: string;
}) {
  const chips = useMentionChips(message);
  const parsed = useMemo(() => parseMessageBody(body, chips), [body, chips]);
  return (
    <CardShell>
      <CardType>{MORE_CARD_WORDS.announcement}</CardType>
      {parsed.empty ? null : <MessageBody parsed={parsed} />}
    </CardShell>
  );
}

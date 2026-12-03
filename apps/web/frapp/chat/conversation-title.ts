import { directChannelDisplayName } from "@repo/hooks";
import type { ChatChannel } from "@/lib/chat/chat-channel";

/**
 * A direct conversation's name: the other person, or the people in a
 * group (`directChannelDisplayName`, as both apps name it). One function
 * for the conversation's header, Messages' rows and a search result's
 * place, so one conversation never reads two ways.
 */
export function conversationTitle(
  channel: Pick<ChatChannel, "name" | "type" | "member_ids">,
  viewerId: string | null,
  byId: Parameters<typeof directChannelDisplayName>[2],
): string {
  return directChannelDisplayName(
    {
      name: channel.name,
      type: channel.type,
      member_ids: channel.member_ids ?? [],
    },
    viewerId,
    byId,
  );
}

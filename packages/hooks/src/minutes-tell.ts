import { useMemo } from "react";
import {
  MINUTES_DRAFT_COPY,
  type MinutesDraftTellRow,
} from "@repo/validation";
import {
  conversationName,
  type ForwardableChannel,
} from "./forward-destinations";
import { useChannels } from "./use-chat";
import { useMemberDisplayNames } from "./use-members";
import { useViewerUserId } from "./use-user";

/**
 * Who a draft's To tell row goes to, in words, for web's and the phone's
 * `frapp/events/minutes-tabs.tsx` (#7531, `spec/behavior/meetings.md`
 * § Messages sent at posting): the member's name, a channel as `#name`, a
 * group conversation by its people, or null while the draft left it open
 * (the chip then says Pick who to tell).
 *
 * The chat's list is read only for a row sent to a conversation, so a draft
 * whose messages all go to members reads nobody's chat.
 */
export function useMinutesTellLabel(row: MinutesDraftTellRow): string | null {
  const channelId = row.to.kind === "channel" ? row.to.channelId : null;
  const channels = useChannels({ enabled: channelId !== null });
  const { byId: names } = useMemberDisplayNames();
  const viewerId = useViewerUserId({ enabled: channelId !== null });
  return useMemo(() => {
    if (row.to.kind !== "channel") return row.toLabel;
    const list = Array.isArray(channels.data)
      ? (channels.data as ForwardableChannel[])
      : [];
    const channel = list.find((one) => one.id === channelId);
    // One the viewer can't read, or not read yet, is still set.
    return channel
      ? conversationName(channel, viewerId, names)
      : MINUTES_DRAFT_COPY.aConversation;
  }, [row, channelId, channels.data, viewerId, names]);
}

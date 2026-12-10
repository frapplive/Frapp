import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { mergeServerRow } from "@repo/chat-core/cache";
import { forwardSendKey, type ForwardSendKey } from "@repo/chat-core/forward";
import {
  chatMessagesKey,
  type ChannelCache,
  type RawChatMessage,
} from "@repo/chat-core/types";
import { useSendMinutes } from "@repo/hooks";
import { MINUTES_CARD_WORDS, type MentionPick } from "@repo/validation";
import { toast } from "../ui/toast";

/**
 * Send for minutes waiting above this conversation's composer (#7285,
 * `spec/behavior/meetings.md` § Sending minutes to a channel), as a
 * forward's Send is (`useForward`): no outbox, the row joins the timeline at
 * once (the Realtime echo merges by id), and a toast says Minutes sent. One
 * that fails rejects, so the composer keeps the minutes and the note
 * waiting; Send again reuses its idempotency key until the note changes.
 */
export function useSendMinutesHere({
  channelId,
  onLanded,
}: {
  channelId: string;
  /** The card is in the timeline: take the list to it. */
  onLanded: () => void;
}): (
  meetingId: string,
  note: string,
  mentionPicks: MentionPick[],
) => Promise<void> {
  const queryClient = useQueryClient();
  const sendMinutes = useSendMinutes().mutateAsync;
  // One key per (minutes, note) as written, so Send again after a lost
  // answer finds the card already sent rather than posting a second.
  const key = useRef<ForwardSendKey | null>(null);
  return useCallback(
    async (meetingId: string, note: string, mentionPicks: MentionPick[]) => {
      key.current = forwardSendKey(key.current, meetingId, note);
      const row = await sendMinutes({
        meetingId,
        channelId,
        content: note,
        mentionPicks,
        clientMessageId: key.current.key,
      });
      key.current = null;
      queryClient.setQueryData<ChannelCache>(
        chatMessagesKey(channelId),
        (cache) =>
          cache
            ? mergeServerRow(cache, row as unknown as RawChatMessage)
            : cache,
      );
      onLanded();
      // The strip going is all a screen reader would otherwise get.
      toast({ line: MINUTES_CARD_WORDS.sent });
    },
    [sendMinutes, channelId, queryClient, onLanded],
  );
}

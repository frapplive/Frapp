"use client";

import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { mergeServerRow } from "@repo/chat-core/cache";
import { forwardSendKey, type ForwardSendKey } from "@repo/chat-core/forward";
import {
  chatMessagesKey,
  type ChannelCache,
  type RawChatMessage,
} from "@repo/chat-core/types";
import type { MentionPick } from "@repo/validation";
import { useForwardMessage, useSendMinutes } from "./use-chat";

/** Sends one thing waiting above a composer, with its note. */
export type ChannelPassSend = (
  id: string,
  note: string,
  mentionPicks: MentionPick[],
) => Promise<RawChatMessage>;

/**
 * Send for what waits above one conversation's composer and goes without
 * an outbox: a forwarded message (#6524, #7028;
 * `spec/behavior/chat/README.md` § Forward) or posted minutes (#7285,
 * `spec/behavior/meetings.md` § Sending minutes to a channel). One for web
 * and the phone; each app keeps only its own toast and what follows.
 *
 * Each send is made under one idempotency key per (message or minutes,
 * note) as written (`forwardSendKey`), so Send again after a lost answer
 * finds the one already made rather than posting a second; the key is let
 * go once it lands, so the same thing sent again is a new one. The row the
 * server answers joins the conversation's timeline at once (the Realtime
 * echo merges by id, so it never doubles), and is what the send resolves
 * with. A failure rejects with the mutation's error and keeps the key.
 */
export function useChannelPass(channelId: string): {
  forward: ChannelPassSend;
  sendMinutes: ChannelPassSend;
} {
  const queryClient = useQueryClient();
  const forwardSend = useForwardMessage().mutateAsync;
  const minutesSend = useSendMinutes().mutateAsync;
  const forwardKey = useRef<ForwardSendKey | null>(null);
  const minutesKey = useRef<ForwardSendKey | null>(null);

  const land = useCallback(
    (row: RawChatMessage) => {
      queryClient.setQueryData<ChannelCache>(
        chatMessagesKey(channelId),
        (cache) => (cache ? mergeServerRow(cache, row) : cache),
      );
      return row;
    },
    [queryClient, channelId],
  );

  const forward = useCallback<ChannelPassSend>(
    async (messageId, note, mentionPicks) => {
      forwardKey.current = forwardSendKey(forwardKey.current, messageId, note);
      const row = await forwardSend({
        messageId,
        channelId,
        content: note,
        mentionPicks,
        clientMessageId: forwardKey.current.key,
      });
      forwardKey.current = null;
      return land(row as unknown as RawChatMessage);
    },
    [forwardSend, channelId, land],
  );

  const sendMinutes = useCallback<ChannelPassSend>(
    async (meetingId, note, mentionPicks) => {
      minutesKey.current = forwardSendKey(minutesKey.current, meetingId, note);
      const row = await minutesSend({
        meetingId,
        channelId,
        content: note,
        mentionPicks,
        clientMessageId: minutesKey.current.key,
      });
      minutesKey.current = null;
      return land(row as unknown as RawChatMessage);
    },
    [minutesSend, channelId, land],
  );

  return { forward, sendMinutes };
}

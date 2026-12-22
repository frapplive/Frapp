import { isKeptChannelDue, watchChannel } from "@repo/chat-core/kept-channel";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

/**
 * A channel kept from an earlier visit paints at once, and one left too long
 * is read again behind its rows (`isKeptChannelDue`): behind them, never in
 * place of them, so a member opening it during an outage still reads what was
 * there. Both apps' `useChatChannel` call it with their channel query.
 *
 * Returns whether that read is still out. It drops the older pages the kept
 * copy held, so a jump to one message waits for it, as it waits for a first
 * load, rather than land on a row that is about to go. A read that failed, or
 * can't start offline, holds nothing back.
 */
export function useKeptChannel(
  channelId: string | null,
  query: {
    isError: boolean;
    isPaused: boolean;
    refetch: (options?: { cancelRefetch?: boolean }) => unknown;
  },
): boolean {
  const queryClient = useQueryClient();
  // Decided once, as the channel opens: a copy doesn't fall due while a
  // thread shows it.
  const [opened, setOpened] = useState(() => ({
    channelId,
    due: channelId !== null && isKeptChannelDue(queryClient, channelId),
  }));
  if (opened.channelId !== channelId) {
    setOpened({
      channelId,
      due: channelId !== null && isKeptChannelDue(queryClient, channelId),
    });
  }
  const { due } = opened;
  const { refetch } = query;
  useEffect(() => {
    if (!channelId) return;
    return watchChannel(queryClient, channelId);
  }, [channelId, queryClient]);
  useEffect(() => {
    // Joins a read already out (a seeded copy's own refresh) rather than
    // restarting it.
    if (channelId && due) void refetch({ cancelRefetch: false });
  }, [channelId, due, refetch]);
  return (
    due &&
    channelId !== null &&
    !query.isError &&
    !query.isPaused &&
    isKeptChannelDue(queryClient, channelId)
  );
}

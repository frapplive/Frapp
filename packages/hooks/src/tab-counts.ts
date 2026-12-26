import { useMemo } from "react";
import { chatTabCounts, sidebarUnreadCounts } from "./channel-sidebar";
import { useChannelUnreadCounts, useChannels } from "./use-chat";

export { useDueTaskCount } from "./calendar-task-view";

/**
 * The counts the phone's Chat tab wears and web's Messages row
 * wears (#8300), from the channel list and the server's unread counts, the
 * reads the channel rows draw from. Both 0 while either is unknown. `but` is
 * a chat left out: the one that is open, beside its way back to the others.
 */
export function useChatTabCounts(but?: string): {
  pings: number;
  conversations: number;
} {
  const channels = useChannels().data as
    { id: string; type: string }[] | undefined;
  const { data, isError } = useChannelUnreadCounts();
  return useMemo(
    () => chatTabCounts(channels, sidebarUnreadCounts({ data, isError }), but),
    [channels, data, isError, but],
  );
}

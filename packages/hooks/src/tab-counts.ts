import { useMemo } from "react";
import { chatTabCounts, sidebarUnreadCounts } from "./channel-sidebar";
import { useChannelUnreadCounts, useChannels } from "./use-chat";

export { useDueTaskCount } from "./calendar-task-view";

/**
 * The counts the phone's Chat and Messages tabs wear and web's Messages row
 * wears (#8300), from the channel list and the server's unread counts, the
 * reads the channel rows draw from. Both 0 while either is unknown.
 */
export function useChatTabCounts(): { pings: number; conversations: number } {
  const channels = useChannels().data as
    | { id: string; type: string }[]
    | undefined;
  const { data, isError } = useChannelUnreadCounts();
  return useMemo(
    () => chatTabCounts(channels, sidebarUnreadCounts({ data, isError })),
    [channels, data, isError],
  );
}

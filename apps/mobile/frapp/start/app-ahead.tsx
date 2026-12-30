import { useEffect, useRef } from "react";
import {
  useCategories,
  useChapterChatBackgroundWhile,
  useChannelNotificationPreferences,
  useChannels,
  useChannelUnreadCounts,
  useSharedConversations,
  useSidebarPreferences,
} from "@repo/hooks";
import { useAppVerdict } from "../gate/use-app-verdict";
import { HOME_PATH } from "../shell/places";

/**
 * Reads what the app opens on while the house is still in front, so walking in
 * lands in the chapter's chat and not on two sets of grey bars, the gate's and
 * then the channel list's. Draws nothing. `onIn` hears once the app has
 * something to show: its gate has answered and its channels are in, or it has
 * something of its own to say instead.
 */
export function AppAhead({ onIn }: { onIn?: () => void }) {
  const { verdict } = useAppVerdict(HOME_PATH);
  const channels = useChannels();
  // Not waited for: the app draws without them, and they are there sooner. A
  // conversation that opened before its background changed color as you read.
  useCategories();
  useChapterChatBackgroundWhile(true);
  useChannelUnreadCounts();
  useChannelNotificationPreferences();
  useSharedConversations();
  useSidebarPreferences();

  const isIn =
    verdict === "open"
      ? channels.data !== undefined || channels.isError
      : verdict !== "hold";
  const said = useRef(false);
  useEffect(() => {
    if (!isIn || !onIn || said.current) return;
    said.current = true;
    onIn();
  }, [isIn, onIn]);
  return null;
}

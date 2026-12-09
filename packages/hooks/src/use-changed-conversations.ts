import { useMemo } from "react";
import { conversationTitle } from "./display-names";
import {
  conversationsYouChanged,
  type ChangedConversation,
} from "./settings-notifications";
import { useChannelNotificationPreferences, useChannels } from "./use-chat";
import { useMemberDisplayNames } from "./use-members";
import { useViewerUserId } from "./use-user";

/**
 * Conversations you changed (Settings › Notifications, 3F2 #7444): the
 * conversations this member set a level on, named as Messages names them,
 * for web's window and the phone's page alike. `failed` is a read that
 * didn't answer, so the row offers Try again instead of a skeleton that
 * never ends.
 */
export function useChangedConversations(): {
  known: boolean;
  failed: boolean;
  retry: () => void;
  changed: ChangedConversation[];
} {
  const preferences = useChannelNotificationPreferences();
  const channels = useChannels();
  const viewerId = useViewerUserId();
  const { byId } = useMemberDisplayNames();
  const changed = useMemo(
    () =>
      conversationsYouChanged(
        preferences.data,
        channels.data as Parameters<typeof conversationsYouChanged>[1],
        (channel) => conversationTitle(channel, viewerId, byId),
      ),
    [preferences.data, channels.data, viewerId, byId],
  );
  const known = Boolean(preferences.data && channels.data);
  return {
    known,
    failed: !known && (preferences.isError || channels.isError),
    retry: () => {
      if (preferences.isError) void preferences.refetch();
      if (channels.isError) void channels.refetch();
    },
    changed,
  };
}

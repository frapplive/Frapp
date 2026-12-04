"use client";

import { useMemo } from "react";
import {
  useChannelNotificationPreferences,
  useSetChannelNotificationLevel,
} from "@repo/hooks";
import {
  CHANNEL_DEFAULT_LEVEL_LABELS,
  channelLevelSource,
  CHAT_NOTIFICATION_LEVELS,
  FOLLOW_MY_SETTING_LABEL,
  followMySettingDescription,
  selectedChannelPick,
  SIDE_PANE_WORDS,
  type ChannelNotificationPick,
} from "@repo/validation";
import { toast } from "../ui/toast";

/** One way a conversation can notify you, as a picker or a menu lists it. */
export type NotificationLevelOption = {
  value: ChannelNotificationPick;
  label: string;
  /** Under "Follow my setting": what that setting is right now. */
  detail?: string;
};

/**
 * How one conversation notifies you, and changing it: a channel's details
 * and a direct conversation's menu ask the same question, so they read and
 * save it here. It saves on the pick (rulebook § 9), and says so only when
 * it couldn't.
 */
export function useNotificationLevel(channelId: string) {
  const preferences = useChannelNotificationPreferences();
  const preference = preferences.data?.find(
    (row) => row.channel_id === channelId,
  );
  const source = preference ? channelLevelSource(preference) : undefined;
  const setLevel = useSetChannelNotificationLevel().mutate;
  const levels = useMemo<NotificationLevelOption[]>(() => {
    const options: NotificationLevelOption[] = CHAT_NOTIFICATION_LEVELS.map(
      (level) => ({ value: level, label: CHANNEL_DEFAULT_LEVEL_LABELS[level] }),
    );
    // Offered only where the server says where a level came from.
    return preference && source !== undefined
      ? [
          {
            value: "follow",
            label: FOLLOW_MY_SETTING_LABEL,
            detail: followMySettingDescription(preference.level, source),
          },
          ...options,
        ]
      : options;
  }, [preference, source]);
  return {
    /** The conversation's level has been read. */
    known: Boolean(preference),
    /** The row that is picked, `null` until it is read. */
    picked: preference ? selectedChannelPick(preference.level, source) : null,
    /** What it comes to right now, whichever row says so: "Every message". */
    nowLabel: preference
      ? CHANNEL_DEFAULT_LEVEL_LABELS[preference.level]
      : null,
    levels,
    pick: (level: ChannelNotificationPick) =>
      setLevel(
        { channelId, level },
        {
          onError: () => toast({ line: SIDE_PANE_WORDS.notificationsFailed }),
        },
      ),
  };
}

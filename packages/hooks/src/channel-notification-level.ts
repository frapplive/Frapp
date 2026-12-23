import { useMemo } from "react";
import {
  CHANNEL_DEFAULT_LEVEL_LABELS,
  CHANNEL_MUTE_LENGTHS,
  channelLevelSource,
  CHAT_NOTIFICATION_LEVELS,
  FOLLOW_MY_SETTING_LABEL,
  followMySettingDescription,
  mutedUntilLabel,
  selectedChannelPick,
  type ChannelNotificationPick,
  type ChatNotificationLevel,
} from "@repo/validation";
import { onFirstTry } from "./first-try";
import {
  useChannelNotificationPreferences,
  useSetChannelMute,
  useSetChannelNotificationLevel,
} from "./use-chat";

/** One way a conversation can notify you, as a picker or a menu lists it. */
export type NotificationLevelOption = {
  value: ChannelNotificationPick;
  label: string;
  /** Under "Follow my setting": what that setting is right now. */
  detail?: string;
};

/** One row of `GET /v1/channels/notification-preferences`, as read here. */
export interface ChannelLevelRow {
  channel_id: string;
  level: ChatNotificationLevel;
  from_chapter_level?: boolean;
  set_on_channel?: boolean;
  follow_level?: ChatNotificationLevel;
  follow_from_chapter_level?: boolean;
  muted_until?: string | null;
}

/**
 * What one conversation's notifications read as, from its row of the
 * member's levels (`undefined` while unread). Pure, so a list of rows (the
 * sidebar's right-click menus, #7833) reads every channel from one query
 * rather than a hook per row.
 */
export function channelNotificationState(
  preference: ChannelLevelRow | undefined,
  now: Date = new Date(),
) {
  const source = preference ? channelLevelSource(preference) : undefined;
  const options: NotificationLevelOption[] = CHAT_NOTIFICATION_LEVELS.map(
    (level) => ({ value: level, label: CHANNEL_DEFAULT_LEVEL_LABELS[level] }),
  );
  // "Follow my setting" is offered only where the server says where a level
  // came from.
  const levels: NotificationLevelOption[] =
    preference && source !== undefined
      ? [
          {
            value: "follow",
            label: FOLLOW_MY_SETTING_LABEL,
            detail: followMySettingDescription(
              preference.level,
              source,
              preference.follow_level
                ? {
                    level: preference.follow_level,
                    fromChapterLevel: Boolean(
                      preference.follow_from_chapter_level,
                    ),
                  }
                : undefined,
            ),
          },
          ...options,
        ]
      : options;
  // A mute that ran out while the read sat in the cache is over: the
  // server reports none once it ends.
  const rawMute = preference?.muted_until ?? null;
  const mutedUntil =
    rawMute && Date.parse(rawMute) > now.getTime() ? rawMute : null;
  return {
    /** The conversation's level has been read. */
    known: Boolean(preference),
    /**
     * The row that is picked, `null` until it is read, and none while a
     * mute for a while runs: the mute says what the channel does then.
     */
    picked: preference
      ? mutedUntil
        ? null
        : selectedChannelPick(preference.level, source)
      : null,
    /** What it comes to right now, whichever row says so: "Every message". */
    nowLabel: preference
      ? CHANNEL_DEFAULT_LEVEL_LABELS[preference.level]
      : null,
    levels,
    /** When a mute for a while ends, or `null` (#7833). */
    mutedUntil,
    /** "Muted until 3:40 PM" while a mute runs. */
    mutedLabel: mutedUntil ? mutedUntilLabel(mutedUntil, now) : null,
    /**
     * What a Notifications row says beside its name, the same wherever it is
     * drawn (a row's menu, a channel's details): the mute while one runs,
     * else what the channel does now. `null` until it is read.
     */
    shownLabel: mutedUntil
      ? mutedUntilLabel(mutedUntil, now)
      : preference
        ? CHANNEL_DEFAULT_LEVEL_LABELS[preference.level]
        : null,
    /**
     * The lengths a mute can run, offered only where the server reports
     * mutes: a server from before #7833 sends no `muted_until` field.
     */
    muteLengths:
      preference && "muted_until" in preference ? CHANNEL_MUTE_LENGTHS : [],
  };
}

/** The writes a conversation's notifications make. */
export function useChannelNotificationWrites(
  onError: (error: unknown) => void,
) {
  const setLevel = useSetChannelNotificationLevel().mutate;
  const setMute = useSetChannelMute().mutate;
  return {
    pick: (channelId: string, level: ChannelNotificationPick) =>
      setLevel({ channelId, level }, { onError }),
    /** Mute for `ms` from now. */
    muteFor: (channelId: string, ms: number) =>
      setMute({ channelId, minutes: Math.round(ms / 60_000) }, { onError }),
    /** End a running mute now. */
    unmute: (channelId: string) =>
      setMute({ channelId, minutes: null }, { onError }),
  };
}

/**
 * How one conversation notifies you, and changing it: a channel's details
 * and a direct conversation's menu ask the same question on the web and the
 * phone, so both read and save it here. It saves on the pick; `onError` is how
 * the app says it couldn't.
 */
export function useNotificationLevel(
  channelId: string,
  onError: (error: unknown) => void,
) {
  const preferences = useChannelNotificationPreferences();
  const preference = preferences.data?.find(
    (row) => row.channel_id === channelId,
  );
  const state = useMemo(
    () => channelNotificationState(preference),
    [preference],
  );
  const writes = useChannelNotificationWrites(onError);
  return {
    ...state,
    /** The level is on its way, so its place is held (`onFirstTry`). */
    coming: onFirstTry(preferences),
    pick: (level: ChannelNotificationPick) => writes.pick(channelId, level),
    muteFor: (ms: number) => writes.muteFor(channelId, ms),
    unmute: () => writes.unmute(channelId),
  };
}

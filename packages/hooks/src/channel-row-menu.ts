import { useMemo } from "react";
import {
  CONVERSATION_MENU_WORDS,
  canCreateChannel,
  categoryIdFromSectionKey,
} from "@repo/validation";
import {
  channelNotificationState,
  useChannelNotificationWrites,
} from "./channel-notification-level";
import {
  CHANNEL_DETAILS_LABEL,
  CHANNEL_NOTIFICATIONS_LABEL,
  COPY_CHANNEL_LINK_LABEL,
  DELETE_CHANNEL_LABEL,
  EDIT_CHANNEL_LABEL,
  MARK_AS_READ_LABEL,
  channelRowActions,
  newChannelHereLabel,
  type ChannelRowActionKey,
} from "./channel-row-actions";
import {
  useChannelNotificationPreferences,
  useMarkChannelRead,
} from "./use-chat";
import {
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
} from "./use-chat-sidebar";
import { usePermissionList } from "./use-user";

/** A channel, as far as its row menu reads it. */
export interface RowMenuChannel {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  hidden?: boolean;
}

/** One row of a channel's menu, before an app gives it its symbol. */
export interface ChannelRowMenuRow {
  key: ChannelRowActionKey;
  label: string;
  /** A second, quieter line: what Notifications is set to now. */
  detail?: string;
  disabled?: boolean;
  danger?: boolean;
  /** For `pinned`'s and `notifications`' symbols. */
  on?: boolean;
  onSelect: () => void;
}

/**
 * A channel's own menu in the new look's channel list (#7833), the rows and
 * what each does, for web's right click and the phone's long press alike,
 * so the two can't drift: the rule is `channelRowActions`, and this wires
 * it. Each app gives every row its symbol, and opens Notifications its own
 * way (a submenu on web, a sheet on the phone) from `notificationsOf`.
 */
export function useChannelRowMenuModel({
  categories,
  isUnread,
  onError,
  on,
}: {
  categories: readonly { id: string; name: string }[];
  isUnread: (channelId: string) => boolean;
  /** A notification write that failed. */
  onError: () => void;
  on: {
    /** Opens the notification levels (web: nothing, its submenu opens itself). */
    notifications: (channel: RowMenuChannel) => void;
    details: (channel: RowMenuChannel) => void;
    copyLink: (channel: RowMenuChannel) => void;
    newChannel: (categoryId: string | null) => void;
    delete: (channel: RowMenuChannel) => void;
    pinFailed: () => void;
  };
}) {
  const levels = useChannelNotificationPreferences();
  const writes = useChannelNotificationWrites(onError);
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const setPinned = useSetChannelPinned({ onError: on.pinFailed }).mutate;
  const markRead = useMarkChannelRead().mutate;
  const permissions = usePermissionList();
  const categoryName = useMemo(() => {
    const names = new Map(categories.map((each) => [each.id, each.name]));
    return (id: string | null | undefined) => (id ? names.get(id) : null);
  }, [categories]);

  const notificationsOf = (channelId: string) =>
    channelNotificationState(
      levels.data?.find((each) => each.channel_id === channelId),
    );

  function rowsFor(
    channel: RowMenuChannel,
  ): (ChannelRowMenuRow | "separator")[] {
    const notify = notificationsOf(channel.id);
    const pinned = pinsKnown ? pinnedIds.has(channel.id) : null;
    const { member, officer } = channelRowActions({
      channel,
      unread: isUnread(channel.id),
      pinned,
      permissions,
      surface: { copyLink: true, edit: true, details: true, newChannel: true },
    });
    const build: Record<ChannelRowActionKey, () => ChannelRowMenuRow | null> = {
      "mark-read": () => ({
        key: "mark-read",
        label: MARK_AS_READ_LABEL,
        onSelect: () => markRead(channel.id),
      }),
      notifications: () => ({
        key: "notifications",
        label: CHANNEL_NOTIFICATIONS_LABEL,
        detail: notify.mutedLabel ?? notify.nowLabel ?? undefined,
        disabled: !notify.known,
        on: notify.mutedUntil !== null,
        onSelect: () => on.notifications(channel),
      }),
      "toggle-pin": () => ({
        key: "toggle-pin",
        label: pinned
          ? CONVERSATION_MENU_WORDS.unpinFromTop
          : CONVERSATION_MENU_WORDS.pinToTop,
        on: pinned === true,
        onSelect: () => setPinned({ channelId: channel.id, pinned: !pinned }),
      }),
      details: () => ({
        key: "details",
        label: CHANNEL_DETAILS_LABEL,
        onSelect: () => on.details(channel),
      }),
      "copy-link": () => ({
        key: "copy-link",
        label: COPY_CHANNEL_LINK_LABEL,
        onSelect: () => on.copyLink(channel),
      }),
      // Channels are never hidden from here: that's a direct conversation's.
      hide: () => null,
      edit: () => ({
        key: "edit",
        label: EDIT_CHANNEL_LABEL,
        onSelect: () => on.details(channel),
      }),
      "new-channel": () => ({
        key: "new-channel",
        label: newChannelHereLabel(categoryName(channel.category_id) ?? null),
        onSelect: () => on.newChannel(channel.category_id ?? null),
      }),
      // Web arranges in Settings, the phone from its filter menu (#7696).
      arrange: () => null,
      delete: () => ({
        key: "delete",
        label: DELETE_CHANNEL_LABEL,
        danger: true,
        onSelect: () => on.delete(channel),
      }),
    };
    const rows = (keys: readonly ChannelRowActionKey[]) =>
      keys.flatMap((key) => {
        const row = build[key]();
        return row ? [row] : [];
      });
    const memberRows = rows(member);
    const officerRows = rows(officer);
    return officerRows.length > 0
      ? [...memberRows, "separator", ...officerRows]
      : memberRows;
  }

  /**
   * A section heading's menu: New channel in that category, for whoever may
   * make one (Paul's pick, 2026-12-13: a right click on a category offers
   * it there). The plain Channels group makes one in no category; Pinned,
   * Direct and System offer nothing, since a channel can't be made in them.
   */
  function sectionRowsFor(sectionKey: string): ChannelRowMenuRow[] {
    if (!canCreateChannel(permissions)) return [];
    const categoryId = categoryIdFromSectionKey(sectionKey);
    if (categoryId === null && sectionKey !== "channels") return [];
    return [
      {
        key: "new-channel",
        label: newChannelHereLabel(categoryName(categoryId) ?? null),
        onSelect: () => on.newChannel(categoryId),
      },
    ];
  }

  return { rowsFor, sectionRowsFor, notificationsOf, writes };
}

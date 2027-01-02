import { useMemo } from "react";
import {
  BETWEEN_WORDS,
  CHANNEL_ALBUM_WORDS,
  CHANNEL_SETTINGS_COPY,
  CONVERSATION_MENU_WORDS,
  can,
  canCreateChannel,
  categoryIdFromSectionKey,
} from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { HIDE_CONVERSATION_LABEL } from "./hide-conversation";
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
  MANAGE_CHANNELS_PERMISSION,
  MARK_AS_READ_LABEL,
  channelRowActions,
  newChannelHereLabel,
  type ChannelRowActionKey,
} from "./channel-row-actions";
import { useAllLevels } from "./shared-conversations";
import { useMarkChannelRead } from "./use-chat";
import {
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
} from "./use-chat-sidebar";
import { useSetChannelAlbum } from "./use-photo-albums";
import { usePermissionList } from "./use-user";

/** A channel, as far as its row menu reads it. */
export interface RowMenuChannel {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  hidden?: boolean;
  /** The photo album it keeps, `null` for none (`GET /v1/channels`). */
  photo_album_id?: string | null;
  /** Someone at another chapter has written in it. */
  can_report?: boolean;
  /** Of one between chapters, whose group is named once somebody answered. */
  texts_left?: number | null;
  closed?: unknown;
}

/** A category heading's own rows (#7899), beside New channel there. */
type CategoryMenuKey =
  "rename-category" | "category-access" | "delete-category";

/** Every row a channel's or a category's menu can hold. */
export type ChannelRowMenuKey = ChannelRowActionKey | CategoryMenuKey;

/** A category heading's rows' words (#7899), as Settings names them. */
export const CATEGORY_MENU_WORDS = {
  rename: CHAPTER_CHANNELS_WORDS.renameTitle,
  access: CHANNEL_SETTINGS_COPY.permissions,
  delete: CHAPTER_CHANNELS_WORDS.deleteConfirm,
} as const;

/**
 * The order every menu built here lists its rows in (#7899; Paul, 12-14:
 * common actions first, rare and destructive ones last behind a line).
 * The first group is what a member reaches for; the second an officer's
 * rarer additions; the last the way out (Hide, Leave), then Delete or Report,
 * red.
 */
const ROW_ORDER: readonly (readonly ChannelRowActionKey[])[] = [
  [
    "details",
    "edit",
    "name",
    "people",
    "notifications",
    "pinned-messages",
    "photo-album",
    "mark-read",
    "toggle-pin",
    "copy-link",
  ],
  ["new-channel", "arrange"],
  ["hide", "leave", "delete", "report"],
];

/** One row of a channel's menu, before an app gives it its symbol. */
export interface ChannelRowMenuRow {
  key: ChannelRowMenuKey;
  label: string;
  /** Its recorded name in analytics, when the label is built at runtime (#8313). */
  track?: string;
  /** A second, quieter line: what Notifications is set to now. */
  detail?: string;
  disabled?: boolean;
  danger?: boolean;
  /** For `pinned`'s and `notifications`' symbols. */
  on?: boolean;
  onSelect: () => void;
}

/**
 * A channel's own menu in the new look (#7833, #7899), the rows and what
 * each does, for web's right click and header ⋯, the phone's long press and
 * header More, and a direct conversation's row and ⋯, so none of them can
 * drift: the rule is `channelRowActions`, and this wires it in one order
 * (`ROW_ORDER`). Each app gives every row its symbol, and opens
 * Notifications its own way (a submenu on web, a sheet on the phone) from
 * `notificationsOf`.
 *
 * A row whose `on` handler a surface leaves out isn't offered there: a
 * surface without `pinnedMessages` has no Pinned messages row, one without
 * `leave` neither hides nor leaves a direct conversation, and one without
 * the category handlers offers only New channel on a category's heading.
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
  onError: (error: unknown) => void;
  on: {
    /** Opens the notification levels (web: nothing, its submenu opens itself). */
    notifications: (channel: RowMenuChannel) => void;
    details: (channel: RowMenuChannel) => void;
    copyLink: (channel: RowMenuChannel) => void;
    newChannel: (categoryId: string | null) => void;
    delete: (channel: RowMenuChannel) => void;
    pinFailed: (error: unknown) => void;
    /** Lists the conversation's pinned messages (#7899). */
    pinnedMessages?: (channel: RowMenuChannel) => void;
    /** Opens the channel's photo album, once one is made too (#6438). */
    openAlbum?: (albumId: string) => void;
    /** The channel's album that couldn't be made. */
    albumFailed?: (error: unknown) => void;
    /** Names a group conversation (#7220). */
    name?: (channel: RowMenuChannel) => void;
    /** Lists a conversation's people (#7899): a group's, or one between chapters. */
    people?: (channel: RowMenuChannel) => void;
    /** Asks first, then hides a one-to-one or leaves a group. */
    leave?: (channel: RowMenuChannel) => void;
    /** Reports a conversation with someone at another chapter. */
    report?: (channel: RowMenuChannel) => void;
    /** A category heading's officer rows (#7899). */
    renameCategory?: (categoryId: string) => void;
    categoryAccess?: (categoryId: string) => void;
    deleteCategory?: (categoryId: string) => void;
  };
}) {
  const levels = useAllLevels();
  const writes = useChannelNotificationWrites(onError);
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const setPinned = useSetChannelPinned({ onError: on.pinFailed }).mutate;
  const markRead = useMarkChannelRead().mutate;
  const channelAlbum = useSetChannelAlbum();
  const permissions = usePermissionList();
  const categoryName = useMemo(() => {
    const names = new Map(categories.map((each) => [each.id, each.name]));
    return (id: string | null | undefined) => (id ? names.get(id) : null);
  }, [categories]);

  /**
   * New channel in `categoryId`, or `null` while the categories don't have
   * it: made without its category, the channel would be in none and open to
   * everyone.
   */
  const newChannelRow = (
    categoryId: string | null,
  ): ChannelRowMenuRow | null => {
    const name = categoryName(categoryId);
    if (name === undefined) return null;
    return {
      key: "new-channel",
      label: newChannelHereLabel(name),
      track: "channel-row-menu: new channel here label",
      onSelect: () => on.newChannel(categoryId),
    };
  };

  const notificationsOf = (channelId: string) =>
    channelNotificationState(
      levels.data?.find((each) => each.channel_id === channelId),
    );

  /**
   * A channel's rows, in `ROW_ORDER`, its groups split by a line. `omit`
   * leaves out rows the surface already shows as buttons of its own (web's
   * header has a Pinned symbol, so its ⋯ has no Pinned messages row).
   */
  function rowsFor(
    channel: RowMenuChannel,
    options: { omit?: readonly ChannelRowActionKey[] } = {},
  ): (ChannelRowMenuRow | "separator")[] {
    const notify = notificationsOf(channel.id);
    const pinned = pinsKnown ? pinnedIds.has(channel.id) : null;
    const { member, officer } = channelRowActions({
      channel,
      unread: isUnread(channel.id),
      pinned,
      permissions,
      surface: {
        copyLink: true,
        edit: true,
        details: true,
        newChannel: true,
        pinnedMessages: on.pinnedMessages !== undefined,
        photoAlbum: on.openAlbum !== undefined,
        group: on.leave !== undefined,
        people: on.people !== undefined,
        report: on.report !== undefined,
      },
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
        detail: notify.shownLabel ?? undefined,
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
      // A one-to-one leaves the member's own list; it asks first.
      hide: () =>
        on.leave
          ? {
              key: "hide",
              label: HIDE_CONVERSATION_LABEL,
              onSelect: () => on.leave?.(channel),
            }
          : null,
      "pinned-messages": () =>
        on.pinnedMessages
          ? {
              key: "pinned-messages",
              label: CONVERSATION_MENU_WORDS.pinnedMessages,
              onSelect: () => on.pinnedMessages?.(channel),
            }
          : null,
      // One tap makes it, with every photo in the channel, and opens it.
      "photo-album": () => ({
        key: "photo-album",
        label: channel.photo_album_id
          ? CHANNEL_ALBUM_WORDS.open
          : CHANNEL_ALBUM_WORDS.make,
        disabled: channelAlbum.isPending,
        onSelect: () =>
          channel.photo_album_id
            ? on.openAlbum?.(channel.photo_album_id)
            : channelAlbum.mutate(
                { channelId: channel.id, following: true },
                {
                  onSuccess: ({ album }) => album && on.openAlbum?.(album.id),
                  onError: on.albumFailed,
                },
              ),
      }),
      name: () =>
        on.name
          ? {
              key: "name",
              label: CONVERSATION_MENU_WORDS.name,
              onSelect: () => on.name?.(channel),
            }
          : null,
      people: () =>
        on.people
          ? {
              key: "people",
              label: CONVERSATION_MENU_WORDS.people,
              onSelect: () => on.people?.(channel),
            }
          : null,
      // Nobody can add you back to a group: red, as Delete is.
      leave: () =>
        on.leave
          ? {
              key: "leave",
              label: CONVERSATION_MENU_WORDS.leave,
              danger: true,
              onSelect: () => on.leave?.(channel),
            }
          : null,
      edit: () => ({
        key: "edit",
        label: EDIT_CHANNEL_LABEL,
        onSelect: () => on.details(channel),
      }),
      "new-channel": () => newChannelRow(channel.category_id ?? null),
      // Arranging is a heading's (#7899) and Settings', not a channel's.
      arrange: () => null,
      delete: () => ({
        key: "delete",
        label: DELETE_CHANNEL_LABEL,
        danger: true,
        onSelect: () => on.delete(channel),
      }),
      report: () => ({
        key: "report",
        label: BETWEEN_WORDS.report,
        danger: true,
        onSelect: () => on.report?.(channel),
      }),
    };
    const offered = new Set([...member, ...officer]);
    for (const key of options.omit ?? []) offered.delete(key);
    const groups = ROW_ORDER.map((keys) =>
      keys.flatMap((key) => {
        if (!offered.has(key)) return [];
        const row = build[key]();
        return row ? [row] : [];
      }),
    ).filter((group) => group.length > 0);
    return groups.flatMap((group, index) =>
      index === 0 ? group : ["separator" as const, ...group],
    );
  }

  /**
   * A section heading's menu: New channel in that category, for whoever may
   * make one (Paul's pick, 2026-12-13: a right click on a category offers
   * it there). The plain Channels group makes one in no category; Pinned,
   * Direct and System offer nothing, since a channel can't be made in them.
   *
   * A real category also offers, to whoever may manage channels (the
   * permission `PATCH` and `DELETE /v1/channels/categories/{id}` check),
   * Rename, Permissions, and Delete category, last behind a line
   * (#7899), as Settings › Chat › Channels has them.
   */
  function sectionRowsFor(
    sectionKey: string,
  ): (ChannelRowMenuRow | "separator")[] {
    const categoryId = categoryIdFromSectionKey(sectionKey);
    if (categoryId === null && sectionKey !== "channels") return [];
    const rows: (ChannelRowMenuRow | "separator")[] = [];
    const newChannel = newChannelRow(categoryId);
    // Its heading is the kept copy's: nothing here would find the category.
    if (!newChannel) return rows;
    if (canCreateChannel(permissions)) rows.push(newChannel);
    if (categoryId === null || !can(MANAGE_CHANNELS_PERMISSION, permissions))
      return rows;
    const { renameCategory, categoryAccess, deleteCategory } = on;
    if (renameCategory) {
      rows.push({
        key: "rename-category",
        label: CATEGORY_MENU_WORDS.rename,
        onSelect: () => renameCategory(categoryId),
      });
    }
    if (categoryAccess) {
      rows.push({
        key: "category-access",
        label: CATEGORY_MENU_WORDS.access,
        onSelect: () => categoryAccess(categoryId),
      });
    }
    if (deleteCategory) {
      if (rows.length > 0) rows.push("separator");
      rows.push({
        key: "delete-category",
        label: CATEGORY_MENU_WORDS.delete,
        danger: true,
        onSelect: () => deleteCategory(categoryId),
      });
    }
    return rows;
  }

  return { rowsFor, sectionRowsFor, notificationsOf, writes };
}

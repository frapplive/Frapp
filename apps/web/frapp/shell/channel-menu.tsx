"use client";

import {
  AtSign,
  Bell,
  BellOff,
  CheckCheck,
  Clock,
  Info,
  Link2,
  ListStart,
  ListX,
  PenLine,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  CHANNEL_DETAILS_LABEL,
  CHANNEL_NOTIFICATIONS_LABEL,
  COPY_CHANNEL_LINK_LABEL,
  DELETE_CHANNEL_LABEL,
  EDIT_CHANNEL_LABEL,
  MARK_AS_READ_LABEL,
  channelNotificationState,
  channelRowActions,
  newChannelHereLabel,
  useChannelNotificationPreferences,
  useChannelNotificationWrites,
  useMarkChannelRead,
  usePermissionList,
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
  type ChannelRowActionKey,
  type ChapterCategoryRow,
} from "@repo/hooks";
import {
  CONVERSATION_MENU_WORDS,
  END_MUTE_LABEL,
  MESSAGE_MENU_WORDS,
  MUTE_FOR_A_WHILE_LABEL,
  SIDE_PANE_WORDS,
  type ChannelNotificationPick,
} from "@repo/validation";
import { DeleteChannelDialog } from "../chat/delete-channel-dialog";
import { NewChannelDialog } from "../chat/new-channel-dialog";
import type { MenuEntry } from "../ui/menu";
import { copyText } from "../ui/copy";
import { toast } from "../ui/toast";
import { chatAddress, useOpenChannel } from "./open-channel";

const LEVEL_ICONS: Record<ChannelNotificationPick, ReactNode> = {
  follow: <SlidersHorizontal />,
  all: <Bell />,
  mentions: <AtSign />,
  off: <BellOff />,
};

/** A channel, as its right-click menu reads it. */
export type MenuChannel = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  hidden?: boolean;
};

/**
 * Each channel row's own menu in the sidebar, on right click (#7833; Paul,
 * 2026-12-10 and 12-13): Mark as read when it's unread, Notifications with
 * what each choice means and a mute for a while, Pin to the top, Channel
 * details, Copy link; then, for whoever may manage channels, Edit channel
 * (the same details, which they change in place), New channel in its
 * category, and Delete channel, red and last, asking for the name.
 *
 * Which rows show is `channelRowActions` in `@repo/hooks`, the rule the
 * phone's press and hold reads. The list's filters stay on the filter
 * symbol, and on a right click on the list's empty space.
 *
 * One read of the member's levels and pins serves every row, so sixty rows
 * don't each hold a query of their own.
 */
export function useChannelRowMenus({
  onOpen,
  categories,
  isUnread,
}: {
  /** Opens a channel. */
  onOpen: (channelId: string) => void;
  categories: readonly ChapterCategoryRow[];
  /** Whether a row reads as unread now, as the list draws it. */
  isUnread: (channelId: string) => boolean;
}) {
  const levels = useChannelNotificationPreferences();
  const writes = useChannelNotificationWrites(() =>
    toast({ line: SIDE_PANE_WORDS.notificationsFailed }),
  );
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const setPinned = useSetChannelPinned({
    onError: () => toast({ line: SIDE_PANE_WORDS.pinToTopFailed }),
  }).mutate;
  const markRead = useMarkChannelRead().mutate;
  const permissions = usePermissionList();
  const { askDetails } = useOpenChannel();

  const [deleting, setDeleting] = useState<MenuChannel | null>(null);
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(
    undefined,
  );
  const categoryName = useMemo(() => {
    const names = new Map(categories.map((each) => [each.id, each.name]));
    return (id: string | null | undefined) => (id ? names.get(id) : null);
  }, [categories]);

  const openDetails = (channel: MenuChannel) => {
    onOpen(channel.id);
    askDetails(channel.id);
  };

  /** One row's entries, built when its menu opens. */
  function entriesFor(channel: MenuChannel): MenuEntry[] {
    const row = levels.data?.find((each) => each.channel_id === channel.id);
    const notify = channelNotificationState(row);
    const pinned = pinsKnown ? pinnedIds.has(channel.id) : null;
    const { member, officer } = channelRowActions({
      channel,
      unread: isUnread(channel.id),
      pinned,
      permissions,
      surface: { copyLink: true, edit: true, details: true, newChannel: true },
    });

    const notifications: MenuEntry[] = notify.levels.map((level) => ({
      label: level.label,
      detail: level.detail,
      icon: LEVEL_ICONS[level.value],
      checked: level.value === notify.picked,
      onSelect: () => writes.pick(channel.id, level.value),
    }));
    if (notify.mutedUntil) {
      notifications.push("separator", {
        label: END_MUTE_LABEL,
        detail: notify.mutedLabel ?? undefined,
        icon: <Bell />,
        onSelect: () => writes.unmute(channel.id),
      });
    } else if (notify.muteLengths.length > 0) {
      notifications.push("separator", {
        label: MUTE_FOR_A_WHILE_LABEL,
        icon: <Clock />,
        onSelect: () => undefined,
        submenu: notify.muteLengths.map((length) => ({
          label: length.label,
          icon: <Clock />,
          onSelect: () => writes.muteFor(channel.id, length.ms),
        })),
      });
    }

    const build: Record<ChannelRowActionKey, () => MenuEntry | null> = {
      "mark-read": () => ({
        label: MARK_AS_READ_LABEL,
        icon: <CheckCheck />,
        onSelect: () => markRead(channel.id),
      }),
      notifications: () => ({
        label: CHANNEL_NOTIFICATIONS_LABEL,
        icon: notify.mutedUntil ? <BellOff /> : <Bell />,
        // What it does now, under its name: a menu is too narrow for it
        // beside, as the board draws it.
        detail: notify.mutedLabel ?? notify.nowLabel ?? undefined,
        disabled: !notify.known,
        onSelect: () => undefined,
        submenu: notifications,
      }),
      "toggle-pin": () => ({
        label: pinned
          ? CONVERSATION_MENU_WORDS.unpinFromTop
          : CONVERSATION_MENU_WORDS.pinToTop,
        icon: pinned ? <ListX /> : <ListStart />,
        onSelect: () => setPinned({ channelId: channel.id, pinned: !pinned }),
      }),
      details: () => ({
        label: CHANNEL_DETAILS_LABEL,
        icon: <Info />,
        onSelect: () => openDetails(channel),
      }),
      "copy-link": () => ({
        label: COPY_CHANNEL_LINK_LABEL,
        icon: <Link2 />,
        onSelect: () =>
          copyText(
            `${window.location.origin}${chatAddress(channel.id)}`,
            MESSAGE_MENU_WORDS.linkCopied,
          ),
      }),
      // Channels are never hidden from here: that's a direct conversation's.
      hide: () => null,
      edit: () => ({
        label: EDIT_CHANNEL_LABEL,
        icon: <PenLine />,
        onSelect: () => openDetails(channel),
      }),
      "new-channel": () => ({
        label: newChannelHereLabel(categoryName(channel.category_id) ?? null),
        icon: <Plus />,
        onSelect: () => setCreatingIn(channel.category_id ?? null),
      }),
      // Web arranges by dragging in Settings › Channels, not from a row.
      arrange: () => null,
      delete: () => ({
        label: DELETE_CHANNEL_LABEL,
        icon: <Trash2 />,
        danger: true,
        onSelect: () => setDeleting(channel),
      }),
    };
    const rows = (keys: readonly ChannelRowActionKey[]) =>
      keys.flatMap((key) => {
        const entry = build[key]();
        return entry ? [entry] : [];
      });
    const memberRows = rows(member);
    const officerRows = rows(officer);
    return officerRows.length > 0
      ? [...memberRows, "separator", ...officerRows]
      : memberRows;
  }

  const dialogs = (
    <>
      <DeleteChannelDialog
        channel={deleting}
        onClose={() => setDeleting(null)}
      />
      <NewChannelDialog
        open={creatingIn !== undefined}
        onOpenChange={(open) => {
          if (!open) setCreatingIn(undefined);
        }}
        categories={categories}
        startCategoryId={creatingIn ?? null}
        onCreated={onOpen}
      />
    </>
  );

  return {
    entriesFor,
    /** Opens New channel in no category: the + over the list. */
    newChannel: () => setCreatingIn(null),
    dialogs,
  };
}

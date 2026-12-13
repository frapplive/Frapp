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
import { useState, type ReactNode } from "react";
import {
  useChannelRowMenuModel,
  type ChannelRowActionKey,
  type ChannelRowMenuRow,
  type ChapterCategoryRow,
  type RowMenuChannel,
} from "@repo/hooks";
import {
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

/** Each row's symbol; `on` is a pinned channel or a running mute. */
function rowIcon(key: ChannelRowActionKey, on: boolean | undefined) {
  switch (key) {
    case "mark-read":
      return <CheckCheck />;
    case "notifications":
      return on ? <BellOff /> : <Bell />;
    case "toggle-pin":
      return on ? <ListX /> : <ListStart />;
    case "details":
      return <Info />;
    case "copy-link":
      return <Link2 />;
    case "edit":
      return <PenLine />;
    case "new-channel":
      return <Plus />;
    case "delete":
      return <Trash2 />;
    default:
      return null;
  }
}

/** A channel, as its right-click menu reads it. */
export type MenuChannel = RowMenuChannel;

/**
 * Each channel row's own menu in the sidebar, on right click (#7833; Paul,
 * 2026-12-10 and 12-13): Mark as read when it's unread, Notifications with
 * what each choice means and a mute for a while, Pin to the top, Channel
 * details, Copy link; then, for whoever may manage channels, Edit channel
 * (the same details, which they change in place), New channel in its
 * category, and Delete channel, red and last, asking for the name. A right
 * click on a category's heading offers New channel there.
 *
 * The rows and what each does are `useChannelRowMenuModel` in `@repo/hooks`,
 * which the phone's press and hold reads too; this gives each its symbol and
 * opens Notifications as a submenu. The list's filters stay on the filter
 * symbol, and on a right click on the list's empty space.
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
  const { askDetails } = useOpenChannel();
  const [deleting, setDeleting] = useState<MenuChannel | null>(null);
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(
    undefined,
  );

  const model = useChannelRowMenuModel({
    categories,
    isUnread,
    onError: () => toast({ line: SIDE_PANE_WORDS.notificationsFailed }),
    on: {
      // Its submenu opens itself.
      notifications: () => undefined,
      details: (channel) => {
        onOpen(channel.id);
        askDetails(channel.id);
      },
      copyLink: (channel) =>
        copyText(
          `${window.location.origin}${chatAddress(channel.id)}`,
          MESSAGE_MENU_WORDS.linkCopied,
        ),
      newChannel: (categoryId) => setCreatingIn(categoryId),
      delete: setDeleting,
      pinFailed: () => toast({ line: SIDE_PANE_WORDS.pinToTopFailed }),
    },
  });

  function notificationEntries(channelId: string): MenuEntry[] {
    const notify = model.notificationsOf(channelId);
    const entries: MenuEntry[] = notify.levels.map((level) => ({
      label: level.label,
      detail: level.detail,
      icon: LEVEL_ICONS[level.value],
      checked: level.value === notify.picked,
      onSelect: () => model.writes.pick(channelId, level.value),
    }));
    if (notify.mutedUntil) {
      entries.push("separator", {
        label: END_MUTE_LABEL,
        detail: notify.mutedLabel ?? undefined,
        icon: <Bell />,
        onSelect: () => model.writes.unmute(channelId),
      });
    } else if (notify.muteLengths.length > 0) {
      entries.push("separator", {
        label: MUTE_FOR_A_WHILE_LABEL,
        icon: <Clock />,
        onSelect: () => undefined,
        submenu: notify.muteLengths.map((length) => ({
          label: length.label,
          icon: <Clock />,
          onSelect: () => model.writes.muteFor(channelId, length.ms),
        })),
      });
    }
    return entries;
  }

  const toEntry = (row: ChannelRowMenuRow, channelId?: string): MenuEntry => ({
    label: row.label,
    // What Notifications does now, under its name: a menu is too narrow
    // for it beside, as the board draws it.
    detail: row.detail,
    icon: rowIcon(row.key, row.on),
    disabled: row.disabled,
    danger: row.danger,
    onSelect: row.onSelect,
    submenu:
      row.key === "notifications" && channelId
        ? notificationEntries(channelId)
        : undefined,
  });

  /** One row's entries, built when its menu opens. */
  const entriesFor = (channel: MenuChannel): MenuEntry[] =>
    model
      .rowsFor(channel)
      .map((row) => (row === "separator" ? row : toEntry(row, channel.id)));

  /** A section heading's entries: New channel there, or none. */
  const sectionEntriesFor = (sectionKey: string): MenuEntry[] =>
    model.sectionRowsFor(sectionKey).map((row) => toEntry(row));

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
    sectionEntriesFor,
    /** Opens New channel in no category: the + over the list. */
    newChannel: () => setCreatingIn(null),
    dialogs,
  };
}

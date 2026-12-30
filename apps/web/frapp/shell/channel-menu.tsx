"use client";

import { useState } from "react";
import {
  HIDE_CONVERSATION_FAILED_TITLE,
  useCategoryActions,
  useChannelRowMenuModel,
  useLeaveChannel,
  type ChannelRowMenuKey,
  type ChannelRowMenuRow,
  type ChapterCategoryRow,
  type RowMenuChannel,
  type ChannelRowActionKey,
} from "@repo/hooks";
import { useCategoryEditing } from "@repo/hooks/chapter-channels-model";
import { failureLine } from "@repo/hooks/error-copy";
import {
  CHANNEL_ALBUM_WORDS,
  CONVERSATION_MENU_WORDS,
  isGroupConversation,
  MESSAGE_MENU_WORDS,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { CategoryAccessDialog } from "../chat/category-access-dialog";
import { CategoryDialogs } from "../chat/category-dialogs";
import {
  LeaveConversationDialog,
  NameConversationDialog,
} from "../chat/conversation-menu";
import { DeleteChannelDialog } from "../chat/delete-channel-dialog";
import { NewChannelDialog } from "../chat/new-channel-dialog";
import { ReportOutsideDialog } from "../chat/report-dialog";
import { notificationEntries } from "../chat/notification-entries";
import type { MenuEntry } from "@repo/ui/web/menu";
import type { SymbolName } from "@repo/ui/web/symbol";
import { errorToast, tellAs } from "@repo/ui/web/toast";
import {
  chatAddress,
  useLeaveForMessages,
  useOpenChannelDesk,
} from "./open-channel";
import { albumAddress } from "./pages";
import { copyText } from "@repo/ui/web/copy";
import { useRouter } from "@repo/ui/web/page-move";

/** Each row's symbol; `on` is a pinned channel or a running mute. */
function rowIcon(key: ChannelRowMenuKey, on: boolean | undefined): SymbolName {
  switch (key) {
    case "mark-read":
      return "readAll";
    case "notifications":
      return on ? "unfollow" : "notifications";
    case "pinned-messages":
      return "pin";
    case "photo-album":
      return "photos";
    case "toggle-pin":
      return on ? "unpinFromTop" : "pinToTop";
    case "details":
      return "details";
    case "copy-link":
      return "link";
    case "people":
      return "people";
    case "edit":
    case "name":
    case "rename-category":
      return "edit";
    case "new-channel":
      return "plus";
    case "arrange":
      return "handle";
    case "category-access":
      return "verified";
    case "hide":
      return "hide";
    case "report":
      return "report";
    case "leave":
      return "leave";
    case "delete":
    case "delete-category":
      return "delete";
  }
}

/** A channel, as its menu reads it. */
export type MenuChannel = RowMenuChannel;

/**
 * A channel's or a direct conversation's own menu, wherever web draws one
 * (#7833, #7899; Paul, 2026-12-10, 12-13 and 12-14): a right click on its
 * row in the sidebar or on Messages, and the ⋯ in its header. One order
 * everywhere: Channel details (Edit channel for whoever may manage
 * channels; a group's Name the conversation), Notifications with what each
 * choice means and a mute for a while, Pinned messages, the channel's photo
 * album (Make a photo album for whoever may manage channels), Mark as read
 * when it's unread, Pin to the top, Copy link; then, for an officer, New channel
 * in its category; then the way out, last: Hide a one-to-one, Leave a
 * group, or Delete a channel, red, asking for its name.
 *
 * A right click on a category's heading offers New channel there and, to
 * whoever may manage channels, Rename category, Who can see and post, and
 * Delete category, last.
 *
 * The rows and what each does are `useChannelRowMenuModel` in `@repo/hooks`,
 * which the phone's press and hold and its header's More read too; this
 * gives each its symbol, opens Notifications as a submenu, and holds the
 * questions the rows ask (delete, leave, name, a category's rename, delete
 * and access) in `dialogs`, to draw once beside the list.
 */
export function useChannelRowMenus({
  onOpen,
  categories,
  isUnread,
  onDetails,
  onPinnedMessages,
  onPeople,
  conversations,
  omit,
}: {
  /** Opens a channel. */
  onOpen: (channelId: string) => void;
  categories: readonly ChapterCategoryRow[];
  /** Whether a row reads as unread now, as the list draws it. */
  isUnread: (channelId: string) => boolean;
  /** Opens a channel's details; the sidebar's opens it, then its details. */
  onDetails?: (channel: MenuChannel) => void;
  /**
   * Opens a conversation's pinned messages. Left out, the menu has no such
   * row: a channel's header has a Pinned symbol of its own.
   */
  onPinnedMessages?: (channel: MenuChannel) => void;
  /** Lists a group's people; left out, the menu has no such row. */
  onPeople?: (channel: MenuChannel) => void;
  /**
   * The menu also serves direct conversations: Name a group, Hide a
   * one-to-one or Leave a group, and Report one with someone at another
   * chapter, each asking first. `titleOf` names the conversation in the
   * question. Leaving the one that is open shows Messages' list again.
   */
  conversations?: { titleOf: (channel: MenuChannel) => string };
  /** Rows this surface already shows as controls of its own. */
  omit?: readonly ChannelRowActionKey[];
}) {
  const { askPane } = useOpenChannelDesk();
  const router = useRouter();
  const [deleting, setDeleting] = useState<MenuChannel | null>(null);
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(
    undefined,
  );
  const [leaving, setLeaving] = useState<MenuChannel | null>(null);
  const [naming, setNaming] = useState<MenuChannel | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [accessOf, setAccessOf] = useState<ChapterCategoryRow | null>(null);
  const categoryActions = useCategoryActions(
    categories,
    tellAs("channel-menu: line"),
  );
  const editing = useCategoryEditing(categoryActions.remove);
  const leave = useLeaveChannel().mutateAsync;
  const showMessages = useLeaveForMessages();
  const categoryOf = (id: string) =>
    categories.find((category) => category.id === id) ?? null;

  const model = useChannelRowMenuModel({
    categories,
    isUnread,
    onError: (error) =>
      errorToast({
        line: failureLine(error, SIDE_PANE_WORDS.notificationsFailed),
        track: "channel-menu: notifications failed",
      }),
    on: {
      // Its submenu opens itself.
      notifications: () => undefined,
      details:
        onDetails ??
        ((channel) => {
          onOpen(channel.id);
          askPane(channel.id, "details");
        }),
      copyLink: (channel) =>
        copyText(
          `${window.location.origin}${chatAddress(channel.id)}`,
          MESSAGE_MENU_WORDS.linkCopied,
          "Copy channel link",
        ),
      newChannel: (categoryId) => setCreatingIn(categoryId),
      delete: setDeleting,
      pinFailed: (error) =>
        errorToast({
          line: failureLine(error, SIDE_PANE_WORDS.pinToTopFailed),
          track: "channel-menu: pin to top failed",
        }),
      pinnedMessages: onPinnedMessages,
      openAlbum: (albumId) => router.push(albumAddress(albumId)),
      albumFailed: (error) =>
        errorToast({
          line: failureLine(error, CHANNEL_ALBUM_WORDS.makeFailed),
          track: "channel-menu: photo album failed",
        }),
      people: onPeople,
      name: conversations ? setNaming : undefined,
      leave: conversations ? setLeaving : undefined,
      report: conversations ? (channel) => setReporting(channel.id) : undefined,
      renameCategory: (id) => editing.setRenaming(categoryOf(id)),
      categoryAccess: (id) => setAccessOf(categoryOf(id)),
      deleteCategory: (id) => editing.setDeleting(categoryOf(id)),
    },
  });

  const toEntry = (row: ChannelRowMenuRow, channelId?: string): MenuEntry => ({
    label: row.label,
    track: "channel-menu: row label",
    // What Notifications does now, under its name: a menu is too narrow
    // for it beside, as the board draws it.
    detail: row.detail,
    icon: rowIcon(row.key, row.on),
    disabled: row.disabled,
    danger: row.danger,
    onSelect: row.onSelect,
    submenu:
      row.key === "notifications" && channelId
        ? notificationEntries(model.notificationsOf(channelId), {
            pick: (level) => model.writes.pick(channelId, level),
            muteFor: (ms) => model.writes.muteFor(channelId, ms),
            unmute: () => model.writes.unmute(channelId),
          })
        : undefined,
  });

  /** One row's entries, built when its menu opens. */
  const entriesFor = (channel: MenuChannel): MenuEntry[] =>
    model
      .rowsFor(channel, { omit })
      .map((row) => (row === "separator" ? row : toEntry(row, channel.id)));

  /** A section heading's entries, or none. */
  const sectionEntriesFor = (sectionKey: string): MenuEntry[] => {
    const rows = model.sectionRowsFor(sectionKey);
    // A menu of one is no menu (Paul, 12-14): the plain Channels heading's
    // only row, New channel, is the + over the list already.
    if (rows.length < 2) return [];
    return rows.map((row) => (row === "separator" ? row : toEntry(row)));
  };

  // The promise, not `mutate`'s own callbacks: those are dropped once this menu
  // has gone, and a header's goes with the conversation it leaves.
  const leaveNow = (channel: MenuChannel) =>
    leave(channel.id).then(
      () => showMessages(channel.id),
      (error: unknown) =>
        errorToast({
          line: isGroupConversation(channel)
            ? failureLine(error, CONVERSATION_MENU_WORDS.leaveFailed)
            : failureLine(error, HIDE_CONVERSATION_FAILED_TITLE),
        }),
    );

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
      <CategoryDialogs
        renaming={editing.renaming}
        deleting={editing.deleting}
        onRename={categoryActions.rename}
        onCloseRename={() => editing.setRenaming(null)}
        onCloseDelete={() => editing.setDeleting(null)}
        onConfirmDelete={editing.confirmDelete}
      />
      <CategoryAccessDialog
        category={accessOf}
        onClose={() => setAccessOf(null)}
      />
      {conversations ? (
        <>
          <LeaveConversationDialog
            open={leaving !== null}
            group={leaving !== null && isGroupConversation(leaving)}
            name={leaving ? conversations.titleOf(leaving) : ""}
            onClose={() => setLeaving(null)}
            onConfirm={() => void (leaving && leaveNow(leaving))}
          />
          <NameConversationDialog
            open={naming !== null}
            channelId={naming?.id ?? ""}
            name={naming?.name ?? ""}
            onClose={() => setNaming(null)}
          />
          <ReportOutsideDialog
            of={reporting ? { channelId: reporting } : null}
            onClose={() => setReporting(null)}
          />
        </>
      ) : null}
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

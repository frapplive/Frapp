import { failureLine } from "@repo/hooks/error-copy";
import { useState, type ReactNode } from "react";
import {
  ARRANGE_CHANNELS_LABEL,
  useCategoryActions,
  useChannelRowMenuModel,
  type ChannelRowActionKey,
  type ChannelRowMenuKey,
  type ChannelRowMenuRow,
  type ChapterCategoryRow,
  type RowMenuChannel,
} from "@repo/hooks";
import { useCategoryEditing } from "@repo/hooks/chapter-channels-model";
import {
  CHANNEL_ALBUM_WORDS,
  MESSAGE_MENU_WORDS,
  SIDE_PANE_WORDS,
  categoryIdFromSectionKey,
  channelLinkUrl,
} from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import type { MenuEntry } from "@repo/ui/phone/menu";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { errorToast, tellAs } from "@repo/ui/phone/toast";
import { albumPath, channelDetailsPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { CategoryAccessSheet } from "./category-access-sheet";
import { CategoryDialogs } from "./category-dialogs";
import { DeleteChannelDialog } from "./delete-channel-dialog";
import { NewChannelSheet } from "./new-channel-sheet";
import { NotificationSheet } from "./notification-sheet";
import { copyText } from "@repo/ui/phone/copy";

type MenuChannel = RowMenuChannel;

/** Each row's symbol, the same thing's glyph web's menus draw; `on` is a pinned row. */
function rowIcon(key: ChannelRowMenuKey, on: boolean | undefined): SymbolName {
  switch (key) {
    case "mark-read":
      return "done";
    case "notifications":
      return "notifications";
    case "toggle-pin":
      return on ? "unpinFromTop" : "pinToTop";
    case "copy-link":
      return "link";
    case "edit":
    case "name":
    case "rename-category":
      return "edit";
    case "new-channel":
      return "plus";
    case "pinned-messages":
      return "pin";
    case "photo-album":
      return "photos";
    case "people":
      return "people";
    case "report":
      return "report";
    case "leave":
      return "leave";
    case "hide":
      return "hide";
    case "arrange":
      return "handle";
    case "category-access":
      return "lock";
    case "delete":
    case "delete-category":
      return "delete";
    default:
      return "details";
  }
}

/**
 * A channel's or a direct conversation's own menu on the phone (#7833,
 * #7899; Paul, 12-10, 12-13 and 12-14), with the rows and order of web's
 * (`useChannelRowMenuModel`, shared, which owns the order): its details
 * (Edit channel for who may manage channels), a group's name,
 * Notifications (with what it does now under it), Pinned messages where the
 * surface lists them, a channel's photo album (Make a photo album for
 * whoever may manage channels), Mark as read while it's unread, pin to the
 * top, Copy link; then, for whoever may manage channels, New channel in that
 * category; and last, behind a line, Hide (a one-to-one), Leave (a group)
 * or Delete channel, red.
 *
 * It is the Chat tab's long press on a channel's row and a category's
 * heading, Messages' long press on a conversation's row, and a
 * conversation's header More (`useConversationMenu`). Notifications opens
 * `NotificationSheet` (its levels and the mute lengths), where web opens a
 * submenu. Details and Edit open the channel's details screen, where an
 * officer changes it in place.
 *
 * A row's handler a surface leaves out isn't offered there: `pinnedMessages`
 * for Pinned messages, `name`, `leave` and `report` (each asks first, in
 * `useConversationActions`) for a direct conversation's. A category's
 * heading offers New channel there and, to who may manage channels, Arrange
 * channels (#7696, moved here from the filter menu, #7899), Rename, Who can
 * see and post and, last behind a line, Delete category, as Settings ›
 * Chat › Channels has them.
 */
export function useChannelRowMenus({
  onOpen,
  categories,
  isUnread,
  pinnedMessages,
  name,
  people,
  leave,
  report,
  onArrange,
  onDeleted,
}: {
  onOpen: (channelId: string) => void;
  categories: readonly ChapterCategoryRow[];
  isUnread: (channelId: string) => boolean;
  /** Lists the conversation's pinned messages: a header's More has it. */
  pinnedMessages?: (channel: MenuChannel) => void;
  /** Names a group conversation (asks first). */
  name?: (channel: MenuChannel) => void;
  /** Lists a group conversation's people: a header's More has it. */
  people?: (channel: MenuChannel) => void;
  /** Hides a one-to-one or leaves a group (asks first). */
  leave?: (channel: MenuChannel) => void;
  /** Reports a conversation with someone at another chapter (asks first). */
  report?: (channel: MenuChannel) => void;
  /** Opens Arrange channels; given only to who may arrange them. */
  onArrange?: () => void;
  /** A channel this menu deleted: a header leaves it. */
  onDeleted?: (channelId: string) => void;
}): {
  /** A channel's entries; `omit` leaves out rows the surface doesn't offer. */
  entriesFor: (
    channel: MenuChannel,
    options?: { omit?: readonly ChannelRowActionKey[] },
  ) => MenuEntry[];
  /** A section heading's entries: New channel there and the officer's, or none. */
  sectionEntriesFor: (sectionKey: string) => MenuEntry[];
  /** Opens New channel in no category: the + over the list. */
  newChannel: () => void;
  node: ReactNode;
} {
  const nav = useShellNav();
  const [notifying, setNotifying] = useState<MenuChannel | null>(null);
  const [deleting, setDeleting] = useState<MenuChannel | null>(null);
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(
    undefined,
  );

  const categoryActions = useCategoryActions(
    categories,
    tellAs("channel-row-menu: line"),
  );
  const editing = useCategoryEditing(categoryActions.remove);
  const [accessOf, setAccessOf] = useState<ChapterCategoryRow | null>(null);
  const categoryById = (id: string) =>
    categories.find((category) => category.id === id) ?? null;

  const model = useChannelRowMenuModel({
    categories,
    isUnread,
    onError: (error) =>
      errorToast({
        line: failureLine(error, SIDE_PANE_WORDS.notificationsFailed),
        track: "channel-row-menu: notifications failed",
      }),
    on: {
      notifications: setNotifying,
      details: (channel) => nav(channelDetailsPath(channel.id)),
      copyLink: (channel) =>
        copyText(
          channelLinkUrl(webAppOrigin(), channel.id),
          MESSAGE_MENU_WORDS.linkCopied,
          "Copy channel link",
        ),
      newChannel: (categoryId) => setCreatingIn(categoryId),
      delete: setDeleting,
      pinFailed: (error) =>
        errorToast({
          line: failureLine(error, SIDE_PANE_WORDS.pinToTopFailed),
          track: "channel-row-menu: pin to top failed",
        }),
      pinnedMessages,
      openAlbum: (albumId) => nav(albumPath(albumId)),
      albumFailed: (error) =>
        errorToast({
          line: failureLine(error, CHANNEL_ALBUM_WORDS.makeFailed),
          track: "channel-row-menu: photo album failed",
        }),
      name,
      people,
      leave,
      report,
      renameCategory: (categoryId) => {
        const category = categoryById(categoryId);
        if (category) editing.setRenaming(category);
      },
      categoryAccess: (categoryId) => setAccessOf(categoryById(categoryId)),
      deleteCategory: (categoryId) => {
        const category = categoryById(categoryId);
        if (category) editing.setDeleting(category);
      },
    },
  });

  const toEntry = (row: ChannelRowMenuRow): MenuEntry => ({
    label: row.label,
    track: `Channel menu: ${row.key}`,
    icon: rowIcon(row.key, row.on),
    detail: row.detail,
    disabled: row.disabled,
    danger: row.danger,
    onSelect: row.onSelect,
  });

  const fromRows = (rows: (ChannelRowMenuRow | "separator")[]) =>
    rows.map((row) => (row === "separator" ? row : toEntry(row)));

  const entriesFor = (
    channel: MenuChannel,
    options?: { omit?: readonly ChannelRowActionKey[] },
  ): MenuEntry[] => fromRows(model.rowsFor(channel, options));

  // Arrange channels sits with New channel on a heading that can hold a
  // channel, for who may arrange them; Pinned's heading offers nothing.
  const sectionEntriesFor = (sectionKey: string): MenuEntry[] => {
    const rows = model.sectionRowsFor(sectionKey);
    const holdsChannels =
      sectionKey === "channels" ||
      categoryIdFromSectionKey(sectionKey) !== null;
    if (onArrange && holdsChannels) {
      const after = rows.findIndex(
        (row) => row !== "separator" && row.key === "new-channel",
      );
      rows.splice(after + 1, 0, {
        key: "arrange",
        label: ARRANGE_CHANNELS_LABEL,
        onSelect: onArrange,
      });
    }
    return fromRows(rows);
  };

  const { writes } = model;
  const node = (
    <>
      <NotificationSheet
        open={notifying !== null}
        state={notifying ? model.notificationsOf(notifying.id) : null}
        onClose={() => setNotifying(null)}
        onPick={(level) => notifying && writes.pick(notifying.id, level)}
        onMute={(ms) => notifying && writes.muteFor(notifying.id, ms)}
        onUnmute={() => notifying && writes.unmute(notifying.id)}
      />
      <DeleteChannelDialog
        channel={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={onDeleted}
      />
      <CategoryDialogs
        renaming={editing.renaming}
        deleting={editing.deleting}
        onRename={categoryActions.rename}
        onCloseRename={() => editing.setRenaming(null)}
        onCloseDelete={() => editing.setDeleting(null)}
        onConfirmDelete={editing.confirmDelete}
      />
      <CategoryAccessSheet
        category={accessOf}
        onClose={() => setAccessOf(null)}
      />
      <NewChannelSheet
        open={creatingIn !== undefined}
        onClose={() => setCreatingIn(undefined)}
        categories={categories}
        startCategoryId={creatingIn ?? null}
        onCreated={onOpen}
      />
    </>
  );

  return {
    entriesFor,
    sectionEntriesFor,
    newChannel: () => setCreatingIn(null),
    node,
  };
}

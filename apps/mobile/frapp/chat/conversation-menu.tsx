import { useMemo, useState, type ReactNode } from "react";
import { router } from "expo-router";
import {
  countsLookUnread,
  sidebarUnreadCounts,
  useCategories,
  useChannelUnreadCounts,
  useLeaveChannel,
  useNameConversationForm,
  HIDE_CONVERSATION_CONFIRM_ACTION,
  HIDE_CONVERSATION_CONFIRM_BODY,
  HIDE_CONVERSATION_FAILED_TITLE,
  hideConversationConfirmTitle,
  type ChapterCategoryRow,
  type RowMenuChannel,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { CONTROL_WORDS, CONVERSATION_MENU_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import type { MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";
import { channelPath, membersPath, TABS } from "../shell/places";
import { useChannelRowMenus } from "./channel-row-menu";

/**
 * What a direct conversation's Name and Leave (or Hide) rows ask first, for
 * every menu that offers them (#7899): a conversation's header More, and
 * its row's long press on Messages. Name opens `NameConversationDialog`;
 * Leave asks before a group is left (red: nobody can add you back), Hide
 * before a one-to-one leaves the member's own list. `onLeft` runs once it
 * has left: a header goes back to Messages, as web's does.
 *
 * The rows themselves are `useChannelRowMenuModel`'s, through
 * `useChannelRowMenus`: pass `name` and `leave` there.
 */
export function useConversationActions({
  titleOf,
  onLeft,
}: {
  /** As Messages names it: the other person, or the group. */
  titleOf: (channel: RowMenuChannel) => string;
  onLeft?: () => void;
}): {
  name: (channel: RowMenuChannel) => void;
  leave: (channel: RowMenuChannel) => void;
  node: ReactNode;
} {
  const leaveChannel = useLeaveChannel().mutate;
  const [naming, setNaming] = useState<RowMenuChannel | null>(null);
  const [leaving, setLeaving] = useState<{
    channel: RowMenuChannel;
    title: string;
  } | null>(null);
  const group = leaving?.channel.type === "GROUP_DM";

  const leaveNow = (channel: RowMenuChannel) => {
    const leftGroup = channel.type === "GROUP_DM";
    leaveChannel(channel.id, {
      onSuccess: () => onLeft?.(),
      onError: (error) =>
        toast({
          line: leftGroup
            ? errorCopy(error, CONVERSATION_MENU_WORDS.leaveFailed)
            : HIDE_CONVERSATION_FAILED_TITLE,
        }),
    });
  };

  const node = (
    <>
      {naming ? (
        <NameConversationDialog
          channelId={naming.id}
          // A group named for its people has no name of its own to start on.
          name={naming.name}
          onClose={() => setNaming(null)}
        />
      ) : null}
      <Dialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        title={
          group
            ? CONVERSATION_MENU_WORDS.leaveTitle
            : hideConversationConfirmTitle(leaving?.title ?? "")
        }
        line={
          group
            ? CONVERSATION_MENU_WORDS.leaveLine
            : HIDE_CONVERSATION_CONFIRM_BODY
        }
        actions={
          <>
            <Button
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setLeaving(null)}
            />
            <Button
              size="base"
              variant={group ? "danger" : "main"}
              label={
                group
                  ? CONVERSATION_MENU_WORDS.leave
                  : HIDE_CONVERSATION_CONFIRM_ACTION
              }
              onPress={() => {
                const asked = leaving;
                setLeaving(null);
                if (asked) leaveNow(asked.channel);
              }}
            />
          </>
        }
      />
    </>
  );
  return {
    name: (channel) => setNaming(channel),
    leave: (channel) => setLeaving({ channel, title: titleOf(channel) }),
    node,
  };
}

/**
 * A conversation's header More on the phone (#7899), a channel's or a
 * direct conversation's, with the rows and order of its row's long press
 * and of web's header ⋯ (`useChannelRowMenus`, over the shared
 * `useChannelRowMenuModel`; web: `apps/web/frapp/chat/conversation.tsx`'s
 * header):
 *
 * - a channel: Channel details (Edit channel for who may manage channels),
 *   Notifications, Pinned messages, Mark as read while it's unread, Pin to
 *   the top, Copy link, then Delete channel last behind a line for an
 *   officer. New channel in its category is the list's, not a
 *   conversation's, so it isn't here.
 * - a group: Name the conversation, People (its members' screen),
 *   Notifications, Pinned messages, Mark as read, Pin to the top, Copy
 *   link, then Leave, red, behind a line.
 * - a one-to-one: the same without Name and People, and Hide in place of
 *   Leave.
 *
 * Notifications opens the levels and Mute for a while (`NotificationSheet`),
 * as the row's long press does. Leaving or hiding goes back to Messages;
 * deleting the channel goes back to Chat. `null`, while the conversation
 * isn't known, has no rows and nothing to draw.
 */
export function useConversationMenu(
  conversation: {
    id: string;
    type: string;
    hidden?: boolean;
    /** The stored name: a group's own, or `group-dm-…` when it has none. */
    name?: string;
    category_id?: string | null;
    /** As Messages names it: the other person, or the group. */
    title: string;
    /** A direct conversation: a one-to-one or a group. */
    direct: boolean;
  } | null,
  onPinned: () => void,
): { entries: MenuEntry[]; node: ReactNode } {
  const categories = useCategories();
  const categoryRows = useMemo(
    () => (categories.data ?? []) as ChapterCategoryRow[],
    [categories.data],
  );
  const counts = sidebarUnreadCounts(useChannelUnreadCounts());
  const direct = conversation?.direct === true;
  const actions = useConversationActions({
    titleOf: () => conversation?.title ?? "",
    // It has left the member's list: Messages shows the list again.
    onLeft: () => router.dismissTo(TABS.messages.path),
  });
  const menus = useChannelRowMenus({
    // New channel is the list's, so nothing is made from here.
    onOpen: (channelId) => router.push(channelPath(channelId)),
    categories: categoryRows,
    isUnread: (channelId) => {
      const unread = counts?.get(channelId);
      return unread ? countsLookUnread(direct, unread, false) : false;
    },
    pinnedMessages: onPinned,
    name: actions.name,
    leave: actions.leave,
    onDeleted: () => router.dismissTo(TABS.chat.path),
  });

  if (!conversation) return { entries: [], node: null };
  const channel: RowMenuChannel = {
    id: conversation.id,
    name: conversation.name ?? "",
    type: conversation.type,
    category_id: conversation.category_id ?? null,
    hidden: conversation.hidden,
  };
  const entries = menus.entriesFor(channel, { omit: ["new-channel"] });
  // A group's people sit under its name, as web's menu has them: the shared
  // model has no row for them, since only a group's header offers it.
  if (conversation.type === "GROUP_DM") {
    const at = entries.findIndex(
      (entry) =>
        entry !== "separator" && entry.label === CONVERSATION_MENU_WORDS.name,
    );
    entries.splice(at + 1, 0, {
      label: CONVERSATION_MENU_WORDS.people,
      icon: "people",
      onSelect: () => router.push(membersPath(conversation.id)),
    });
  }
  return {
    entries,
    node: (
      <>
        {menus.node}
        {actions.node}
      </>
    ),
  };
}

/**
 * Names a group conversation, or takes its name off (#7220), as web's
 * `NameConversationDialog` does and with the same rules
 * (`@repo/hooks/name-conversation`): it opens on the group's name, or empty
 * for one named for its people; Save is greyed until there is a new name of
 * 1 to 100 characters, and "Remove name" shows only when the group has a
 * name of its own. The answer goes straight into this phone's channel
 * caches, so the header and Messages change at once; the others see it on
 * their next read of the list.
 *
 * Mounted only while open, so each opening starts on the name it has now.
 */
function NameConversationDialog({
  channelId,
  name,
  onClose,
}: {
  channelId: string;
  name: string;
  onClose: () => void;
}) {
  const form = useNameConversationForm({ channelId, name, onDone: onClose });
  return (
    <Dialog
      open
      onClose={onClose}
      title={CONVERSATION_MENU_WORDS.nameTitle}
      line={CONVERSATION_MENU_WORDS.nameLine}
      actions={
        <>
          {form.canRemove ? (
            <Button
              size="base"
              label={CONVERSATION_MENU_WORDS.nameRemove}
              pending={form.sending === "remove"}
              onPress={form.remove}
            />
          ) : null}
          <Button size="base" label={CONTROL_WORDS.cancel} onPress={onClose} />
          <Button
            size="base"
            variant="main"
            label={CONVERSATION_MENU_WORDS.nameSave}
            unmet={form.unmet}
            pending={form.sending === "save"}
            onPress={form.save}
          />
        </>
      }
    >
      <Field label={CONVERSATION_MENU_WORDS.nameField} error={form.problem}>
        <TextField
          size="base"
          value={form.draft}
          placeholder={CONVERSATION_MENU_WORDS.namePlaceholder}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={form.save}
          onChangeText={form.setDraft}
        />
      </Field>
    </Dialog>
  );
}

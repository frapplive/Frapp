import { useState } from "react";
import { router } from "expo-router";
import {
  groupHasOwnName,
  groupNameCheck,
  groupNameDraft,
  nameGroupConversationFailure,
  useNameGroupConversation,
  HIDE_CONVERSATION_CONFIRM_ACTION,
  HIDE_CONVERSATION_CONFIRM_BODY,
  HIDE_CONVERSATION_FAILED_TITLE,
  HIDE_CONVERSATION_LABEL,
  hideConversationConfirmTitle,
  useLeaveChannel,
  useNotificationLevel,
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  CONTROL_WORDS,
  CONVERSATION_MENU_WORDS,
  SIDE_PANE_WORDS,
  type ChannelNotificationPick,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import type { MenuEntry } from "../ui/menu";
import { PickerList } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";
import { TABS } from "../shell/places";

/** What a direct conversation's three dots may offer, and what each row does. */
type ConversationMenuInput = {
  /** A group is left; a one-to-one is hidden. */
  group: boolean;
  /** Already hidden from the member's list: Hide isn't offered again. */
  hidden: boolean;
  /** How it notifies you, once that has been read. */
  notify: { known: boolean; nowLabel: string | null };
  /** Pinned to the top of the member's list, `null` until their pins are read. */
  pinnedToTop: boolean | null;
  on: {
    /** A group's first row: asks for its name. */
    name: () => void;
    /** Pushes the conversation's pinned messages. */
    pinned: () => void;
    /** Opens the sheet of levels. */
    notify: () => void;
    pinToTop: (pinned: boolean) => void;
    /** Asks first: Leave for a group, Hide for a one-to-one. */
    leave: () => void;
  };
};

/**
 * A direct conversation's own menu on the phone, in the order web's
 * `conversationMenu` lists it (R15Messages, "A group conversation"; R6DMs):
 * a group's name ("Name the conversation", #7220, which a one-to-one
 * doesn't have), its pinned messages (#6993), how it notifies you with what
 * that is now,
 * whether it sits at the top of your list, then the way out under a line. A
 * group is left, in red, because nobody can be added back; a one-to-one is
 * only hidden from your own list.
 *
 * Web's next row for a group, People, isn't offered yet: the phone's
 * Members screen lists a channel's readers, and a row that opens nothing is
 * never shown. Notifications opens a sheet of its levels, where web opens a
 * submenu.
 */
function conversationMenu(input: ConversationMenuInput): MenuEntry[] {
  const { group, notify, on } = input;
  const rows: MenuEntry[] = [];
  if (group) {
    rows.push({
      label: CONVERSATION_MENU_WORDS.name,
      icon: "edit",
      onSelect: on.name,
    });
  }
  rows.push(pinnedRow(on.pinned), {
    label: SIDE_PANE_WORDS.notifications,
    icon: "notifications",
    detail: notify.nowLabel ?? undefined,
    disabled: !notify.known,
    onSelect: on.notify,
  });
  if (input.pinnedToTop !== null) {
    const pinned = input.pinnedToTop;
    rows.push({
      label: pinned
        ? CONVERSATION_MENU_WORDS.unpinFromTop
        : CONVERSATION_MENU_WORDS.pinToTop,
      // Not the pin: that symbol is a message's.
      icon: pinned ? "unpinFromTop" : "pinToTop",
      onSelect: () => on.pinToTop(!pinned),
    });
  }
  if (group) {
    rows.push("separator", {
      label: CONVERSATION_MENU_WORDS.leave,
      icon: "leave",
      danger: true,
      onSelect: on.leave,
    });
  } else if (!input.hidden) {
    rows.push("separator", {
      label: HIDE_CONVERSATION_LABEL,
      icon: "hide",
      onSelect: on.leave,
    });
  }
  return rows;
}

/** The row that pushes a conversation's pinned messages, as web's menu names it. */
function pinnedRow(onSelect: () => void): MenuEntry {
  return {
    label: CONVERSATION_MENU_WORDS.pinnedMessages,
    icon: "pin",
    onSelect,
  };
}

/**
 * A conversation's menu, wired: its rows for the header's More, and what
 * they open (the sheet of notification levels, the question before it
 * leaves the list) to draw beside the screen. Leaving goes back to
 * Messages, as web's does.
 *
 * A channel's More holds only its pinned messages (#6993): web gives a
 * channel a Pinned symbol of its own, and the phone's header keeps to
 * search and More, as Slack's and Discord's phone headers do (note 107 on
 * #6993). Its details need no row here: the title, with its chevron, opens
 * them at the top of Members (#7038). `null`, while the conversation isn't
 * known, has no rows and nothing to draw.
 */
export function useConversationMenu(
  conversation: {
    id: string;
    type: string;
    hidden?: boolean;
    /** The stored name: a group's own, or `group-dm-…` when it has none. */
    name?: string;
    /** As Messages names it: the other person, or the group. */
    title: string;
    /** A direct conversation, which has the whole menu; a channel has Pinned. */
    direct: boolean;
  } | null,
  onPinned: () => void,
): { entries: MenuEntry[]; node: React.ReactNode } {
  // Only a direct conversation reads what its menu's other rows need.
  const direct = conversation?.direct === true ? conversation : null;
  const channel = direct ?? { id: "", type: "", title: "", hidden: false };
  const channelId = channel.id;
  const group = channel.type === "GROUP_DM";
  const notify = useNotificationLevel(channelId, () =>
    toast({ line: SIDE_PANE_WORDS.notificationsFailed }),
  );
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const pinToTop = useSetChannelPinned({
    onError: () => toast({ line: SIDE_PANE_WORDS.pinToTopFailed }),
  }).mutate;
  const leave = useLeaveChannel().mutate;
  const [picking, setPicking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [naming, setNaming] = useState(false);

  const entries = !conversation
    ? []
    : !direct
      ? [pinnedRow(onPinned)]
      : conversationMenu({
          group,
          hidden: channel.hidden === true,
          notify,
          pinnedToTop: pinsKnown ? pinnedIds.has(channelId) : null,
          on: {
            name: () => setNaming(true),
            pinned: onPinned,
            notify: () => setPicking(true),
            pinToTop: (pinned) => pinToTop({ channelId, pinned }),
            leave: () => setLeaving(true),
          },
        });

  const leaveNow = () =>
    leave(channelId, {
      // It has left the member's list: Messages shows the list again.
      onSuccess: () => router.dismissTo(TABS.messages.path),
      onError: (error) =>
        toast({
          line: group
            ? errorCopy(error, CONVERSATION_MENU_WORDS.leaveFailed)
            : HIDE_CONVERSATION_FAILED_TITLE,
        }),
    });

  const node = (
    <>
      {group && naming ? (
        <NameConversationDialog
          channelId={channelId}
          name={direct?.name ?? ""}
          onClose={() => setNaming(false)}
        />
      ) : null}
      <Sheet
        open={picking}
        onClose={() => setPicking(false)}
        title={SIDE_PANE_WORDS.notifications}
      >
        <PickerList<ChannelNotificationPick>
          value={notify.picked}
          options={notify.levels}
          onPick={(level) => {
            setPicking(false);
            if (level !== notify.picked) notify.pick(level);
          }}
        />
      </Sheet>
      <Dialog
        open={leaving}
        onClose={() => setLeaving(false)}
        title={
          group
            ? CONVERSATION_MENU_WORDS.leaveTitle
            : hideConversationConfirmTitle(channel.title)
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
              onPress={() => setLeaving(false)}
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
                setLeaving(false);
                leaveNow();
              }}
            />
          </>
        }
      />
    </>
  );
  return { entries, node: direct ? node : null };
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
  const rename = useNameGroupConversation();
  const [draft, setDraft] = useState(() => groupNameDraft(name));
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sending, setSending] = useState<"save" | "remove" | null>(null);
  const check = groupNameCheck(draft, name);

  const send = (next: string | null) => {
    if (rename.isPending) return;
    setRefusal(null);
    setSending(next === null ? "remove" : "save");
    rename.mutate(
      { id: channelId, name: next },
      {
        onSuccess: onClose,
        onError: (error) => {
          setSending(null);
          setRefusal(nameGroupConversationFailure(error, next));
        },
      },
    );
  };
  const save = () => {
    if (!check.unmet) send(draft.trim());
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={CONVERSATION_MENU_WORDS.nameTitle}
      line={CONVERSATION_MENU_WORDS.nameLine}
      actions={
        <>
          {groupHasOwnName(name) ? (
            <Button
              size="base"
              label={CONVERSATION_MENU_WORDS.nameRemove}
              pending={sending === "remove"}
              onPress={() => send(null)}
            />
          ) : null}
          <Button size="base" label={CONTROL_WORDS.cancel} onPress={onClose} />
          <Button
            size="base"
            variant="main"
            label={CONVERSATION_MENU_WORDS.nameSave}
            unmet={check.unmet}
            pending={sending === "save"}
            onPress={save}
          />
        </>
      }
    >
      <Field
        label={CONVERSATION_MENU_WORDS.nameField}
        error={check.problem ?? refusal}
      >
        <TextField
          size="base"
          value={draft}
          placeholder={CONVERSATION_MENU_WORDS.namePlaceholder}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={save}
          onChangeText={(text) => {
            setDraft(text);
            setRefusal(null);
          }}
        />
      </Field>
    </Dialog>
  );
}

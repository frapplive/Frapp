import {
  AtSign,
  Bell,
  BellOff,
  EyeOff,
  ListStart,
  ListX,
  LogOut,
  Pin,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import type { NotificationLevelOption } from "@repo/hooks/channel-notification-level";
import {
  HIDE_CONVERSATION_CONFIRM_ACTION,
  HIDE_CONVERSATION_CONFIRM_BODY,
  HIDE_CONVERSATION_LABEL,
  hideConversationConfirmTitle,
} from "@repo/hooks/hide-conversation";
import {
  CONTROL_WORDS,
  CONVERSATION_MENU_WORDS,
  SIDE_PANE_WORDS,
  type ChannelNotificationPick,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import type { MenuEntry } from "../ui/menu";

const LEVEL_ICONS: Record<ChannelNotificationPick, ReactNode> = {
  follow: <SlidersHorizontal />,
  all: <Bell />,
  mentions: <AtSign />,
  off: <BellOff />,
};

/** What a direct conversation's three dots may offer, and what each row does. */
export type ConversationMenuInput = {
  /** A group: it has people to list, and is left; a one-to-one is hidden. */
  group: boolean;
  /** Already hidden from the member's list: Hide isn't offered again. */
  hidden: boolean;
  /** How it notifies you, once that has been read (`useNotificationLevel`). */
  notify: {
    known: boolean;
    picked: ChannelNotificationPick | null;
    nowLabel: string | null;
    levels: readonly NotificationLevelOption[];
  };
  /** Pinned to the top of the member's list, `null` until their pins are read. */
  pinnedToTop: boolean | null;
  on: {
    people: () => void;
    pinned: () => void;
    notify: (level: ChannelNotificationPick) => void;
    pinToTop: (pinned: boolean) => void;
    /** Asks first: Leave for a group, Hide for a one-to-one. */
    leave: () => void;
  };
};

/**
 * A direct conversation's own menu (R15Messages, "A group conversation"; a
 * one-to-one's is R6DMs' three dots): its people, its pinned messages, how
 * it notifies you with what that is now, whether it sits at the top of your
 * list, then the way out under a line. A group is left, in red, because
 * nobody can be added back; a one-to-one is only hidden from your own list.
 *
 * The board's first row, "Name the conversation", isn't here yet. The API
 * for it is `PUT /v1/channels/{id}/name` (#6449: any member of the group;
 * null clears the name); the row is the Messages step's to add (#6450).
 */
export function conversationMenu(input: ConversationMenuInput): MenuEntry[] {
  const { group, notify, on } = input;
  const rows: MenuEntry[] = [];
  if (group) {
    rows.push({
      label: CONVERSATION_MENU_WORDS.people,
      icon: <Users />,
      onSelect: on.people,
    });
  }
  rows.push({
    label: CONVERSATION_MENU_WORDS.pinnedMessages,
    icon: <Pin />,
    onSelect: on.pinned,
  });
  rows.push({
    label: SIDE_PANE_WORDS.notifications,
    icon: <Bell />,
    // What it is set to now, under the row's name: beside it, as the board
    // draws it, "Only @mentions" doesn't fit a menu's width.
    detail: notify.nowLabel ?? undefined,
    disabled: !notify.known,
    onSelect: () => undefined,
    submenu: notify.levels.map((level) => ({
      label: level.label,
      detail: level.detail,
      icon: LEVEL_ICONS[level.value],
      checked: level.value === notify.picked,
      onSelect: () => on.notify(level.value),
    })),
  });
  if (input.pinnedToTop !== null) {
    const pinned = input.pinnedToTop;
    rows.push({
      label: pinned
        ? CONVERSATION_MENU_WORDS.unpinFromTop
        : CONVERSATION_MENU_WORDS.pinToTop,
      // Not the pin: that symbol is the row above's, the pinned messages.
      icon: pinned ? <ListX /> : <ListStart />,
      onSelect: () => on.pinToTop(!pinned),
    });
  }
  if (group) {
    rows.push("separator", {
      label: CONVERSATION_MENU_WORDS.leave,
      icon: <LogOut />,
      danger: true,
      onSelect: on.leave,
    });
  } else if (!input.hidden) {
    rows.push("separator", {
      label: HIDE_CONVERSATION_LABEL,
      icon: <EyeOff />,
      onSelect: on.leave,
    });
  }
  return rows;
}

/**
 * Asks before a conversation leaves the member's list. Leaving a group
 * can't be taken back, so its button is red; hiding a one-to-one destroys
 * nothing and says what does and doesn't happen
 * (`@repo/hooks/hide-conversation`).
 */
export function LeaveConversationDialog({
  open,
  group,
  name,
  onClose,
  onConfirm,
}: {
  open: boolean;
  group: boolean;
  /** The other person, for a one-to-one's question. */
  name: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={
        group
          ? CONVERSATION_MENU_WORDS.leaveTitle
          : hideConversationConfirmTitle(name)
      }
      line={
        group
          ? CONVERSATION_MENU_WORDS.leaveLine
          : HIDE_CONVERSATION_CONFIRM_BODY
      }
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant={group ? "danger" : "main"}
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {group
              ? CONVERSATION_MENU_WORDS.leave
              : HIDE_CONVERSATION_CONFIRM_ACTION}
          </Button>
        </>
      }
    />
  );
}

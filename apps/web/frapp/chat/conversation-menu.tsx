import {
  AtSign,
  Bell,
  BellOff,
  EyeOff,
  ListStart,
  ListX,
  LogOut,
  PenLine,
  Pin,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  groupHasOwnName,
  groupNameCheck,
  groupNameDraft,
  nameGroupConversationFailure,
  useNameGroupConversation,
} from "@repo/hooks";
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
import { Field, TextField } from "../ui/field";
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
    /** A group's first row: opens {@link NameConversationDialog}. */
    name: () => void;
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
 * one-to-one's is R6DMs' three dots): a group's name, its people, its
 * pinned messages, how
 * it notifies you with what that is now, whether it sits at the top of your
 * list, then the way out under a line. A group is left, in red, because
 * nobody can be added back; a one-to-one is only hidden from your own list.
 *
 * A group's first row is "Name the conversation" (#7220), as iMessage and
 * WhatsApp put a group's name first in its info. Any member of the group
 * may (`PUT /v1/channels/{id}/name`). A one-to-one has no name of its own:
 * each side reads the other's, so its menu has no such row.
 */
export function conversationMenu(input: ConversationMenuInput): MenuEntry[] {
  const { group, notify, on } = input;
  const rows: MenuEntry[] = [];
  if (group) {
    rows.push({
      label: CONVERSATION_MENU_WORDS.name,
      icon: <PenLine />,
      onSelect: on.name,
    });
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

/**
 * Names a group conversation, or takes its name off (#7220). It opens on the
 * group's name, or empty for a group named for its people; Save stays off
 * until there is a new name of 1 to 100 characters, and "Remove name" shows
 * only when the group has a name of its own. The answer goes straight into
 * this client's channel caches (`useNameGroupConversation`), so the header
 * and the list change at once; nothing is pushed to the others, who see the
 * name on their next read of the list.
 */
export function NameConversationDialog({
  open,
  channelId,
  name,
  onClose,
}: {
  open: boolean;
  channelId: string;
  /** The group's stored name: `group-dm-…` when it has none. */
  name: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={CONVERSATION_MENU_WORDS.nameTitle}
      line={CONVERSATION_MENU_WORDS.nameLine}
    >
      {/* Mounted while open, so each opening starts on the name it has now. */}
      {open ? (
        <NameConversationForm
          channelId={channelId}
          name={name}
          onClose={onClose}
        />
      ) : null}
    </Dialog>
  );
}

function NameConversationForm({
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
  // Which button sent it, so only that one spins.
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

  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!check.unmet) send(draft.trim());
      }}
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
          onChange={(event) => {
            setDraft(event.target.value);
            setRefusal(null);
          }}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:gap-2">
        {groupHasOwnName(name) ? (
          <Button
            variant="quiet"
            pending={sending === "remove"}
            onClick={() => send(null)}
          >
            {CONVERSATION_MENU_WORDS.nameRemove}
          </Button>
        ) : null}
        <span className="fr:flex-1" />
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={check.unmet}
          pending={sending === "save"}
        >
          {CONVERSATION_MENU_WORDS.nameSave}
        </Button>
      </div>
    </form>
  );
}

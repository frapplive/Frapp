import {
  Bookmark,
  BookmarkMinus,
  CalendarClock,
  Clock,
  Copy,
  Flag,
  Forward,
  Link,
  Lock,
  Mail,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Trash2,
} from "lucide-react";
import type { MessageActions } from "@repo/chat-core/message-actions";
import { CLOSE_POLL_LABEL } from "@repo/chat-core/polls";
import {
  MESSAGE_REMINDER_PRESETS,
  messageReminderPresetTime,
} from "@repo/hooks/use-message-reminders";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { moreEntry, type MenuEntry } from "../ui/menu";

/** What the menu on one message may offer, and what each row does. */
export type MessageMenuInput = {
  /** The viewer sent it. */
  own: boolean;
  actions: MessageActions;
  /** The words Copy text copies, or `null` where there are none. */
  copyText: string | null;
  saved: boolean;
  /** Pin or unpin: `channels:manage` (`canChangeMessagePin`). */
  canPin: boolean;
  pinned: boolean;
  /** Someone else's message the unread count would count. */
  canMarkUnread: boolean;
  /** A message in a channel's own list, which a link can open. */
  canCopyLink: boolean;
  /** Opens or starts its thread (`opensThread`, where threads are offered). */
  canThread: boolean;
  /** A sent message that is still there: anyone who reads it may be reminded. */
  canRemind: boolean;
  /** An open poll the viewer may end early (`closablePoll`, #6804). */
  canClosePoll: boolean;
  /** A message that can be passed on (`MessageActions.canForward`, #6524). */
  canForward: boolean;
  on: {
    reply: () => void;
    thread: () => void;
    edit: () => void;
    copyText: () => void;
    toggleSaved: () => void;
    togglePinned: () => void;
    markUnread: () => void;
    copyLink: () => void;
    /** Reminds the viewer of the message at a preset's time. */
    remind: (at: Date) => void;
    /** Opens the day and time pickers. */
    remindPick: () => void;
    report: () => void;
    delete: () => void;
    /** Asks, then closes the poll. */
    closePoll: () => void;
    /** Asks where to forward it. */
    forward: () => void;
  };
};

/**
 * The menu on a message (R6Menu, R15Messages): the rows used most, then More
 * with the rare ones, Report last. On the viewer's own message Edit takes
 * Reply's place and Delete takes Report's, in red. Delete is always drawn
 * last under a line of its own (`menuOrder`, the same on the phone), so a
 * moderator who may do both sees Report, a line, then Delete. Only what the
 * member may do is listed.
 *
 * Remind me opens today's times beside it (`MESSAGE_REMINDER_PRESETS`, the
 * ones the phone offers), each worked out as it is pressed, and then "Pick a
 * day and time". Only the viewer ever sees their reminders.
 *
 * An open poll's creator, and anyone who manages the channel, find Close
 * poll first in More (#6804); it asks before it ends the voting.
 *
 * Forward leads More's sharing rows, before Copy link, on the viewer's own
 * messages too (`spec/behavior/chat/README.md` § Forward). It asks only
 * where (`forward-picker.tsx`, #6524).
 */
export function messageMenu(input: MessageMenuInput): MenuEntry[] {
  const { own, actions, on } = input;
  const main: MenuEntry[] = [];
  if (own && actions.canEdit) {
    main.push({
      label: MESSAGE_MENU_WORDS.edit,
      icon: <Pencil />,
      onSelect: on.edit,
    });
  } else if (!own && actions.canReply) {
    main.push({
      label: MESSAGE_MENU_WORDS.reply,
      icon: <Reply />,
      onSelect: on.reply,
    });
  }
  if (input.canThread) {
    main.push({
      label: MESSAGE_MENU_WORDS.replyInThread,
      icon: <MessageSquare />,
      onSelect: on.thread,
    });
  }
  if (input.copyText) {
    main.push({
      label: MESSAGE_MENU_WORDS.copyText,
      icon: <Copy />,
      onSelect: on.copyText,
    });
  }
  main.push(
    input.saved
      ? {
          label: MESSAGE_MENU_WORDS.saved,
          icon: <BookmarkMinus />,
          onSelect: on.toggleSaved,
        }
      : {
          label: MESSAGE_MENU_WORDS.save,
          icon: <Bookmark />,
          onSelect: on.toggleSaved,
        },
  );

  const rare: MenuEntry[] = [];
  // R6Cards draws no control on the card, so closing a poll sits with the
  // rest in More (R6Menu), first, as the one thing done to the card itself.
  if (input.canClosePoll) {
    rare.push({
      label: CLOSE_POLL_LABEL,
      icon: <Lock />,
      onSelect: on.closePoll,
    });
  }
  if (input.canPin) {
    rare.push(
      input.pinned
        ? {
            label: MESSAGE_MENU_WORDS.unpin,
            icon: <PinOff />,
            onSelect: on.togglePinned,
          }
        : {
            label: MESSAGE_MENU_WORDS.pin,
            icon: <Pin />,
            onSelect: on.togglePinned,
          },
    );
  }
  if (input.canRemind) {
    rare.push({
      label: MESSAGE_MENU_WORDS.remindMe,
      icon: <Clock />,
      onSelect: () => undefined,
      submenu: [
        ...MESSAGE_REMINDER_PRESETS.map((preset): MenuEntry => ({
          label: preset.label,
          icon: <Clock />,
          onSelect: () => on.remind(messageReminderPresetTime(preset.id)),
        })),
        "separator",
        {
          label: MESSAGE_MENU_WORDS.remindPick,
          icon: <CalendarClock />,
          onSelect: on.remindPick,
        },
      ],
    });
  }
  if (input.canMarkUnread) {
    rare.push({
      label: MESSAGE_MENU_WORDS.markUnread,
      icon: <Mail />,
      onSelect: on.markUnread,
    });
  }
  if (input.canForward) {
    rare.push({
      label: MESSAGE_MENU_WORDS.forward,
      icon: <Forward />,
      onSelect: on.forward,
    });
  }
  if (input.canCopyLink) {
    rare.push({
      label: MESSAGE_MENU_WORDS.copyLink,
      icon: <Link />,
      onSelect: on.copyLink,
    });
  }
  const last: MenuEntry[] = [];
  if (actions.canReport) {
    last.push({
      label: MESSAGE_MENU_WORDS.report,
      icon: <Flag />,
      onSelect: on.report,
    });
  }
  if (actions.canDelete) {
    last.push({
      label: MESSAGE_MENU_WORDS.delete,
      icon: <Trash2 />,
      onSelect: on.delete,
      danger: true,
    });
  }
  if (rare.length > 0 && last.length > 0) rare.push("separator");
  rare.push(...last);
  if (rare.length > 0) main.push("separator", moreEntry(rare));
  return main;
}

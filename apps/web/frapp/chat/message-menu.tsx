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
import {
  MESSAGE_MENU_ROW_LABELS,
  messageMenuRows,
  type MessageMenuRowId,
} from "@repo/chat-core/message-menu";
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
 * The menu on a message (R6Menu, R15Messages), in the order both apps share
 * (`messageMenuRows` in `@repo/chat-core/message-menu`, which the phone's
 * press-and-hold sheet draws too): the rows used most, then More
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
  const { on } = input;
  const rows = messageMenuRows({
    ...input,
    canCopyText: !!input.copyText,
    // Web keeps Forward leading More's sharing rows (the phone's sheet has
    // it in the main group, #7028).
    forwardIn: "rare",
  });
  const entry = (id: MessageMenuRowId): MenuEntry => {
    const label = MESSAGE_MENU_ROW_LABELS[id];
    switch (id) {
      case "edit":
        return { label, icon: <Pencil />, onSelect: on.edit };
      case "reply":
        return { label, icon: <Reply />, onSelect: on.reply };
      case "replyInThread":
        return { label, icon: <MessageSquare />, onSelect: on.thread };
      case "copyText":
        return { label, icon: <Copy />, onSelect: on.copyText };
      case "save":
        return { label, icon: <Bookmark />, onSelect: on.toggleSaved };
      case "unsave":
        return { label, icon: <BookmarkMinus />, onSelect: on.toggleSaved };
      // R6Cards draws no control on the card, so closing a poll sits with
      // the rest in More (R6Menu), first, as the one thing done to the card.
      case "closePoll":
        return { label, icon: <Lock />, onSelect: on.closePoll };
      case "pin":
        return { label, icon: <Pin />, onSelect: on.togglePinned };
      case "unpin":
        return { label, icon: <PinOff />, onSelect: on.togglePinned };
      case "remindMe":
        return {
          label,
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
        };
      case "markUnread":
        return { label, icon: <Mail />, onSelect: on.markUnread };
      case "forward":
        return { label, icon: <Forward />, onSelect: on.forward };
      case "copyLink":
        return { label, icon: <Link />, onSelect: on.copyLink };
      case "report":
        return { label, icon: <Flag />, onSelect: on.report };
      case "delete":
        return { label, icon: <Trash2 />, onSelect: on.delete, danger: true };
    }
  };
  const main = rows.main.map(entry);
  const rare: MenuEntry[] = rows.rare.map(entry);
  if (rare.length > 0 && rows.last.length > 0) rare.push("separator");
  rare.push(...rows.last.map(entry));
  if (rare.length > 0) main.push("separator", moreEntry(rare));
  return main;
}

import { MESSAGE_MENU_WORDS } from "@repo/validation";
import type { MessageActions } from "./message-actions";
import { CLOSE_POLL_LABEL } from "./polls";

/**
 * One row of a message's menu, named for what it does. Web's right-click
 * menu and the phone's press-and-hold sheet both draw these, in this order,
 * each with its own symbol (#6978).
 */
export type MessageMenuRowId =
  | "edit"
  | "reply"
  | "replyInThread"
  | "copyText"
  | "save"
  | "unsave"
  | "closePoll"
  | "pin"
  | "unpin"
  | "remindMe"
  | "markUnread"
  | "forward"
  | "copyLink"
  | "report"
  | "delete";

/** What the menu on one message may offer. */
export type MessageMenuRowsInput = {
  /** The viewer sent it. */
  own: boolean;
  actions: Pick<
    MessageActions,
    "canEdit" | "canReply" | "canReport" | "canDelete"
  >;
  /** It has words Copy text would copy (`copyableText`). */
  canCopyText: boolean;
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
  /**
   * Where Forward sits (#7028): `rare` on web, leading More's sharing rows;
   * `main` on the phone, right after Reply in thread
   * (`spec/behavior/chat/README.md` § Forward, R6Phones).
   */
  forwardIn: "main" | "rare";
};

/**
 * The rows of a message's menu (R6Menu, R6Phones), in order: `main`, the
 * rows used most; `rare`, the ones behind More on web and a scroll away on
 * the phone; and `last`, Report then Delete, which both apps draw under a
 * line of their own with Delete in red (`menuOrder`). On the viewer's own
 * message Edit takes Reply's place and Delete takes Report's. Only what the
 * member may do is listed.
 *
 * An open poll's creator, and anyone who manages the channel, find Close
 * poll first among the rare rows (#6804). On web Forward leads the sharing
 * rows, before Copy link; on the phone it is a main row, right after Reply
 * in thread (`forwardIn`, #7028). Either way it is offered on the viewer's
 * own messages too (`spec/behavior/chat/README.md` § Forward).
 */
export function messageMenuRows(input: MessageMenuRowsInput): {
  main: MessageMenuRowId[];
  rare: MessageMenuRowId[];
  last: MessageMenuRowId[];
} {
  const { own, actions } = input;
  const main: MessageMenuRowId[] = [];
  if (own && actions.canEdit) main.push("edit");
  else if (!own && actions.canReply) main.push("reply");
  if (input.canThread) main.push("replyInThread");
  if (input.canForward && input.forwardIn === "main") main.push("forward");
  if (input.canCopyText) main.push("copyText");
  main.push(input.saved ? "unsave" : "save");

  const rare: MessageMenuRowId[] = [];
  if (input.canClosePoll) rare.push("closePoll");
  if (input.canPin) rare.push(input.pinned ? "unpin" : "pin");
  if (input.canRemind) rare.push("remindMe");
  if (input.canMarkUnread) rare.push("markUnread");
  if (input.canForward && input.forwardIn === "rare") rare.push("forward");
  if (input.canCopyLink) rare.push("copyLink");

  const last: MessageMenuRowId[] = [];
  if (actions.canReport) last.push("report");
  if (actions.canDelete) last.push("delete");
  return { main, rare, last };
}

/** Each row's words, one wording for both apps. */
export const MESSAGE_MENU_ROW_LABELS: Record<MessageMenuRowId, string> = {
  edit: MESSAGE_MENU_WORDS.edit,
  reply: MESSAGE_MENU_WORDS.reply,
  replyInThread: MESSAGE_MENU_WORDS.replyInThread,
  copyText: MESSAGE_MENU_WORDS.copyText,
  save: MESSAGE_MENU_WORDS.save,
  unsave: MESSAGE_MENU_WORDS.saved,
  closePoll: CLOSE_POLL_LABEL,
  pin: MESSAGE_MENU_WORDS.pin,
  unpin: MESSAGE_MENU_WORDS.unpin,
  remindMe: MESSAGE_MENU_WORDS.remindMe,
  markUnread: MESSAGE_MENU_WORDS.markUnread,
  forward: MESSAGE_MENU_WORDS.forward,
  copyLink: MESSAGE_MENU_WORDS.copyLink,
  report: MESSAGE_MENU_WORDS.report,
  delete: MESSAGE_MENU_WORDS.delete,
};

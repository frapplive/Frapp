import { MESSAGE_MENU_WORDS, PHOTOS_COPY } from "@repo/validation";
import { blockActionLabel } from "./block-copy";
import { withForwardedMasked, type BlockState } from "./blocks";
import { CLOSE_CARD_FAILED_TITLE, canCloseCard } from "./card-closing";
import type { ClosableCardKind } from "./chat-client";
import { CHAT_MUTE_COPY } from "./chat-mute";
import { CHAT_TIMEOUT_COPY } from "./chat-timeout";
import {
  ADD_GIF_FAVORITE_LABEL,
  REMOVE_GIF_FAVORITE_LABEL,
  canChangeMessagePin,
  copyableText,
  isOwnMessage,
  messageActionsFor,
  opensThread,
  type MessageActions,
  type MessageActionsContext,
} from "./message-actions";
import {
  CLOSE_FIND_TIME_CONFIRM_BODY,
  CLOSE_FIND_TIME_CONFIRM_LABEL,
  CLOSE_FIND_TIME_CONFIRM_TITLE,
  CLOSE_FIND_TIME_MAKES_EVENT_BODY,
  CLOSE_FIND_TIME_MENU_LABEL,
  closingMakesEvent,
  readFindTimePayload,
} from "./find-times";
import {
  CLOSE_FORM_CONFIRM_BODY,
  CLOSE_FORM_CONFIRM_LABEL,
  CLOSE_FORM_CONFIRM_TITLE,
  CLOSE_FORM_LABEL,
  readFormPayload,
} from "./forms";
import { CLOSE_POLL_LABEL } from "./polls";
import {
  CLOSE_SIGNUP_CONFIRM_BODY,
  CLOSE_SIGNUP_CONFIRM_LABEL,
  CLOSE_SIGNUP_CONFIRM_TITLE,
  CLOSE_SIGNUP_LABEL,
  readSignupPayload,
} from "./signups";
import type { ChatMessage } from "./types";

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
  | "copyImage"
  | "savePhotos"
  | "closePoll"
  | "closeSignup"
  | "closeForm"
  | "closeFindTime"
  | "flag"
  | "mention"
  | "pin"
  | "unpin"
  | "remindMe"
  | "addToAgenda"
  | "markUnread"
  | "favoriteGif"
  | "unfavoriteGif"
  | "forward"
  | "copyLink"
  | "removePreview"
  | "report"
  | "timeOut"
  | "mute"
  | "block"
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
  /**
   * Copy Image has one photo to copy (`photoToCopy`), on an app that can put
   * a picture on the clipboard (#8634). Absent: no such row.
   */
  canCopyImage?: boolean;
  /**
   * A message that is still there and holds at least one photo
   * (`viewerImages`), which the member can save or download from here
   * (#7567). Absent: no such row.
   */
  canSavePhotos?: boolean;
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
  /**
   * The open card the viewer may close early (#7590): a sign-up, a form or
   * a Find a time (`closableCardKind`). Absent or `null`: no such row.
   */
  closeCard?: ClosableCardKind | null;
  /** A message that can be passed on (`MessageActions.canForward`, #6524). */
  canForward: boolean;
  /**
   * Where Forward sits (#7028): `rare` on web, leading More's sharing rows;
   * `main` on the phone, right after Reply in thread
   * (`spec/behavior/chat/README.md` § Forward, R6Phones).
   */
  forwardIn: "main" | "rare";
  /**
   * Flag (#3921): put a flag on the message, change it or take it off
   * (`canFlagMessage`). Each app opens the flags beside the row.
   */
  canFlag?: boolean;
  /**
   * Someone else's message in a conversation the viewer can post in:
   * Mention puts `@Name` in the composer's draft.
   */
  canMention?: boolean;
  /**
   * A GIF message the viewer may keep for their picker's Favorites
   * (`messageGifToFavorite`, where GIFs are set up): `add` or `remove` by
   * whether it is starred. Absent: no row.
   */
  gifFavorite?: "add" | "remove" | null;
  /**
   * The channel has a next meeting whose agenda is still open, and the
   * message has words to put on it (#7689). Offered on anyone's message.
   */
  canAddToAgenda?: boolean;
  /** The sender's Remove preview (#4806, `canRemoveLinkPreview`). */
  canRemovePreview?: boolean;
  /** Time out the sender (#6006): `timeOutOfferedIn` and `canTimeOutSender`. */
  canTimeOut?: boolean;
  /** Mute the sender (#6334): `muteOfferedIn` and `canMuteSender`. */
  canMute?: boolean;
  /** Block the sender (#2687): `MessageActions.canBlock`. */
  canBlock?: boolean;
  /**
   * The conversation is between chapters: no row for what a chapter keeps to
   * its own channels, whatever else here says the viewer may do.
   */
  between?: boolean;
};

/** What the open conversation adds to {@link messageMenuInputFor}. */
export type MessageMenuContext = MessageActionsContext & {
  /** The viewer's block list, which masks a forward's copy (#4864). */
  blockState: BlockState;
  /** The conversation offers threads and the app can open one. */
  threads: boolean;
  /** Where Forward sits in this app ({@link MessageMenuRowsInput.forwardIn}). */
  forwardIn: MessageMenuRowsInput["forwardIn"];
};

/** The menu's inputs on one message, derived once for both apps. */
export type MessageMenuFor = {
  /** What the message offers (`messageActionsFor`); nothing when `!canOpen`. */
  actions: MessageActions;
  /**
   * The words Copy text copies, or `null` where there are none. A forward's
   * copy is copied only where the viewer's block list clears its author, as
   * its card draws it (`withForwardedMasked`, #6997).
   */
  copyText: string | null;
  /**
   * The rows' inputs every conversation shares. Each app sets what only it
   * knows on top (Close poll, Flag, the moderation rows) and narrows a row
   * it has no handler for; a thread narrows pin, Mark unread and its own
   * thread.
   */
  rows: MessageMenuRowsInput;
};

/**
 * Whether the member may edit a message as what it is: a thread's reply as a
 * reply, anything else, a thread's first message included, as a post in the
 * channel. A read-only channel's thread can still take replies.
 */
export function mayWriteAs(
  messageId: string,
  /** The thread the menu is in, or `null` outside one. */
  threadRootId: string | null,
  { canPost, canReply }: { canPost: boolean; canReply: boolean },
): boolean {
  const isReply = threadRootId !== null && messageId !== threadRootId;
  return isReply ? canReply : canPost;
}

/**
 * One place for the rules behind a message's menu (#6997): what it offers,
 * the masked Copy text, Pin for `channels:manage`, Mark unread on someone
 * else's message the unread count would count (never an imported row),
 * Copy link on a channel's own message, Reply in thread where threads are
 * offered, Remind me on a message still there, and Forward. Web's menu, its
 * thread pane and the phone's press-and-hold sheet all start here, so the
 * rules can't drift between them.
 */
export function messageMenuInputFor(
  message: ChatMessage,
  viewerId: string | null,
  context: MessageMenuContext,
): MessageMenuFor {
  const actions = messageActionsFor(message, viewerId, context);
  const copyText = copyableText(
    withForwardedMasked(message, context.blockState, viewerId),
  );
  return {
    actions,
    copyText,
    rows: {
      own: isOwnMessage(message, viewerId),
      actions,
      canCopyText: !!copyText,
      canPin: canChangeMessagePin(
        message,
        context.canManageChannel,
        context.inAuditLog,
      ),
      pinned: !!message.is_pinned,
      // The unread count never counts the viewer's own, an imported row or
      // a blocked member's, so moving the cursor there would change nothing.
      canMarkUnread: actions.canReport && message.kind !== "imported",
      canCopyLink: !message.thread_root_id,
      canThread: context.threads && opensThread(message),
      canRemind: !message.is_deleted,
      canClosePoll: false,
      canForward: actions.canForward,
      forwardIn: context.forwardIn,
      between: context.between,
    },
  };
}

/**
 * The rows of a message's menu (R6Menu, R6Phones), in order: `main`, the
 * rows used most; `rare`, the ones behind More on web and a scroll away on
 * the phone; and `last`, Report then Delete, which both apps draw under a
 * line of their own with Delete in red (`menuOrder`). On the viewer's own
 * message Edit takes Reply's place and Delete takes Report's. Only what the
 * member may do is listed.
 *
 * An open poll's creator, and anyone who manages the channel, find Close
 * poll first among the rare rows (#6804), and Close sign-ups, Close form or
 * Close Find a time in its place on those cards (#7590), each asking
 * today's question first. On web Forward leads the sharing
 * rows, before Copy link; on the phone it is a main row, right after Reply
 * in thread (`forwardIn`, #7028). Either way it is offered on the viewer's
 * own messages too (`spec/behavior/chat/README.md` § Forward).
 *
 * A message with photos offers Copy Image right after Copy text, where the
 * press says which photo (`copyImage`, #8634), then all of them to the
 * computer or the camera roll (`savePhotos`, #7567), so a member needn't open
 * the viewer first; {@link savePhotosLabel} words that one for each app.
 *
 * In a channel with a next meeting, Add to agenda follows Remind me
 * (#7689): the two rows that carry a message forward to a later moment.
 *
 * Today's chat offers the rest too, and the new look keeps them (#7590):
 * Flag and Mention lead the rare rows after Close poll, the GIF star sits
 * beside the sharing rows, and Remove preview ends them. The moderation
 * rows, Time out, Mute and Block, sit with Report under the line, in
 * today's order, before Delete; Block is in red with Delete.
 *
 * Between chapters the rows in {@link CHAPTER_ONLY_ROWS} are left out.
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
  if (input.canCopyImage) main.push("copyImage");
  // Where WhatsApp, Messenger and Slack put Save or Download on a photo:
  // straight after copying (#7567).
  if (input.canSavePhotos) main.push("savePhotos");

  const rare: MessageMenuRowId[] = [];
  if (input.canClosePoll) rare.push("closePoll");
  if (input.closeCard) rare.push(CLOSE_CARD_ROW[input.closeCard]);
  if (input.canFlag) rare.push("flag");
  if (input.canMention) rare.push("mention");
  if (input.canPin) rare.push(input.pinned ? "unpin" : "pin");
  if (input.canRemind) rare.push("remindMe");
  if (input.canAddToAgenda) rare.push("addToAgenda");
  if (input.canMarkUnread) rare.push("markUnread");
  if (input.gifFavorite) {
    rare.push(input.gifFavorite === "add" ? "favoriteGif" : "unfavoriteGif");
  }
  if (input.canForward && input.forwardIn === "rare") rare.push("forward");
  if (input.canCopyLink) rare.push("copyLink");
  if (input.canRemovePreview) rare.push("removePreview");

  const last: MessageMenuRowId[] = [];
  if (actions.canReport) last.push("report");
  if (input.canTimeOut) last.push("timeOut");
  if (input.canMute) last.push("mute");
  if (input.canBlock) last.push("block");
  if (actions.canDelete) last.push("delete");
  if (!input.between) return { main, rare, last };
  const shared = (rows: MessageMenuRowId[]) =>
    rows.filter((row) => !CHAPTER_ONLY_ROWS.has(row));
  return { main: shared(main), rare: shared(rare), last: shared(last) };
}

/**
 * The menu on a message whose files are still going up (`canStopSending`).
 * Delete drops it, and asks nothing first: nobody else has seen it.
 */
export const SENDING_MENU_ROWS: ReturnType<typeof messageMenuRows> = {
  main: ["copyText"],
  rare: [],
  last: ["delete"],
};

/** What a conversation between chapters has no use for, or no one to do. */
const CHAPTER_ONLY_ROWS: ReadonlySet<MessageMenuRowId> = new Set([
  "flag",
  "pin",
  "unpin",
  "remindMe",
  "addToAgenda",
  "forward",
  "removePreview",
  "timeOut",
  "mute",
]);

/** Each row's words, one wording for both apps. */
export const MESSAGE_MENU_ROW_LABELS: Record<MessageMenuRowId, string> = {
  edit: MESSAGE_MENU_WORDS.edit,
  reply: MESSAGE_MENU_WORDS.reply,
  replyInThread: MESSAGE_MENU_WORDS.replyInThread,
  copyText: MESSAGE_MENU_WORDS.copyText,
  copyImage: PHOTOS_COPY.copyImage,
  savePhotos: MESSAGE_MENU_WORDS.downloadPhotos(1),
  closePoll: CLOSE_POLL_LABEL,
  closeSignup: CLOSE_SIGNUP_LABEL,
  closeForm: CLOSE_FORM_LABEL,
  closeFindTime: CLOSE_FIND_TIME_MENU_LABEL,
  flag: MESSAGE_MENU_WORDS.flag,
  mention: MESSAGE_MENU_WORDS.mention,
  pin: MESSAGE_MENU_WORDS.pin,
  unpin: MESSAGE_MENU_WORDS.unpin,
  remindMe: MESSAGE_MENU_WORDS.remindMe,
  addToAgenda: MESSAGE_MENU_WORDS.addToAgenda,
  markUnread: MESSAGE_MENU_WORDS.markUnread,
  favoriteGif: ADD_GIF_FAVORITE_LABEL,
  unfavoriteGif: REMOVE_GIF_FAVORITE_LABEL,
  forward: MESSAGE_MENU_WORDS.forward,
  copyLink: MESSAGE_MENU_WORDS.copyLink,
  removePreview: MESSAGE_MENU_WORDS.removePreview,
  report: MESSAGE_MENU_WORDS.report,
  timeOut: CHAT_TIMEOUT_COPY.action,
  mute: CHAT_MUTE_COPY.menu,
  // Named for the sender where the app knows them (`blockActionLabel`).
  block: blockActionLabel(null),
  delete: MESSAGE_MENU_WORDS.delete,
};

/** Each closable card's row. */
const CLOSE_CARD_ROW: Record<ClosableCardKind, MessageMenuRowId> = {
  signup: "closeSignup",
  form: "closeForm",
  find_time: "closeFindTime",
};

/**
 * Which card the viewer may close early from its menu (#7590): an open
 * sign-up, form or Find a time on the server, which they posted or whose
 * channel they manage (`canCloseCard`, today's rule on both apps), else
 * `null`. A poll has its own row (`canClosePoll`). The API enforces it
 * (`ChatCardService.closeCard`); this only keeps the menu honest.
 */
export function closableCardKind(
  message: ChatMessage,
  viewerId: string | null,
  now: number,
  canManageChannels: boolean,
): ClosableCardKind | null {
  const kind = message.kind;
  const card =
    kind === "signup"
      ? readSignupPayload(message)
      : kind === "form"
        ? readFormPayload(message)
        : kind === "find_time"
          ? readFindTimePayload(message)
          : null;
  if (
    !card ||
    (kind !== "signup" && kind !== "form" && kind !== "find_time") ||
    !canCloseCard(message, card, viewerId, now, canManageChannels)
  ) {
    return null;
  }
  return kind;
}

/** What Close asks, and `failed`, which titles a refusal before its reason. */
export interface CloseCardQuestion {
  title: string;
  body: string;
  confirm: string;
  failed: string;
}

/**
 * What Close asks before it closes a card (#7590), the words today's web
 * dialogs and phone alerts use: closing stops every claim or answer and
 * can't be undone. A Find a time whose event closing makes says that too
 * (#9181), since everyone invited hears of it at once.
 */
export function closeCardQuestion(
  message: ChatMessage,
  kind: ClosableCardKind,
  now: number,
): CloseCardQuestion {
  const question = CLOSE_CARD_QUESTION[kind];
  return kind === "find_time" && closingMakesEvent(message, now)
    ? { ...question, body: CLOSE_FIND_TIME_MAKES_EVENT_BODY }
    : question;
}

const CLOSE_CARD_QUESTION: Record<ClosableCardKind, CloseCardQuestion> = {
  signup: {
    title: CLOSE_SIGNUP_CONFIRM_TITLE,
    body: CLOSE_SIGNUP_CONFIRM_BODY,
    confirm: CLOSE_SIGNUP_CONFIRM_LABEL,
    failed: CLOSE_CARD_FAILED_TITLE.signup,
  },
  form: {
    title: CLOSE_FORM_CONFIRM_TITLE,
    body: CLOSE_FORM_CONFIRM_BODY,
    confirm: CLOSE_FORM_CONFIRM_LABEL,
    failed: CLOSE_CARD_FAILED_TITLE.form,
  },
  find_time: {
    title: CLOSE_FIND_TIME_CONFIRM_TITLE,
    body: CLOSE_FIND_TIME_CONFIRM_BODY,
    confirm: CLOSE_FIND_TIME_CONFIRM_LABEL,
    failed: CLOSE_CARD_FAILED_TITLE.find_time,
  },
};

/** The rows both apps draw in red: Block and Delete. */
export function isDangerRow(id: MessageMenuRowId): boolean {
  return id === "block" || id === "delete";
}

/**
 * The `savePhotos` row's words (#7567): web and the desktop app download the
 * message's photos ("Download photo", "Download 3 photos"); the phone saves
 * them to its camera roll, named as the phone names it ("Save to Photos" on
 * iOS, "Save 3 photos to your gallery" on Android).
 */
export function savePhotosLabel(
  where: { app: "web" } | { app: "phone"; place: string },
  count: number,
): string {
  return where.app === "web"
    ? MESSAGE_MENU_WORDS.downloadPhotos(count)
    : MESSAGE_MENU_WORDS.savePhotos(count, where.place);
}

import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { Keyboard, type View } from "react-native";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { blockActionLabel } from "@repo/chat-core/block-copy";
import type { BlockState } from "@repo/chat-core/blocks";
import { canMuteSender, muteOfferedIn } from "@repo/chat-core/chat-mute";
import {
  canTimeOutSender,
  timeOutOfferedIn,
} from "@repo/chat-core/chat-timeout";
import { canFlagMessage } from "@repo/chat-core/flags";
import {
  canMentionSender,
  flagChoices,
  flagPicked,
  GIF_FAVORITE_FAILED,
  senderTarget,
  starrableGif,
} from "@repo/chat-core/message-extras";
import { forwardTargetOf, type ForwardTarget } from "@repo/chat-core/forward";
import {
  canStopSending,
  copyableText,
  DELETE_MESSAGE_CONFIRM_BODY,
  DELETE_MESSAGE_CONFIRM_LABEL,
  DELETE_MESSAGE_CONFIRM_TITLE,
  type MemberLookup,
} from "@repo/chat-core/message-actions";
import {
  photoToCopy,
  viewerImages,
  type ViewerImage,
} from "@repo/chat-core/attachments";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import {
  closableCardKind,
  type CloseCardQuestion,
  closeCardQuestion,
  messageMenuInputFor,
  messageMenuRows,
  savePhotosLabel,
} from "@repo/chat-core/message-menu";
import { reactionPick } from "@repo/chat-core/reaction-spelling";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useGifAvailability,
  useGifFavorites,
  resolveAuthorName,
  useMessageAttachments,
  useToggleMessageGifFavorite,
} from "@repo/hooks";
import {
  canAddMessageToAgenda,
  useMessageToAgenda,
  type ChannelMeetingEvent,
} from "@repo/hooks/channel-meeting";
import { failureLine } from "@repo/hooks/error-copy";
import type { ForwardDestination } from "@repo/hooks/forward-destinations";
import type {
  ModerationTarget,
  MuteTarget,
} from "@repo/hooks/moderation-forms";
import { useRemindMe } from "@repo/hooks/use-message-reminders";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import {
  can,
  CONTROL_WORDS,
  isBetweenChapters,
  MESSAGE_MENU_WORDS,
  messageLinkUrl,
  type ChatMessageFlag,
  toastLine,
} from "@repo/validation";
import { DELETE_MESSAGE_FAILED_TITLE } from "@/lib/chat/confirm-delete-message";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { CAMERA_ROLL_NAME, canSavePhotos, savePhotos } from "@/lib/save-photos";
import { offerPhotosSettings, tellSave } from "@/lib/use-save-photos";
import { Button } from "@repo/ui/phone/button";
import { copyImage } from "../ui/copy-image";
import { Dialog } from "@repo/ui/phone/dialog";
import { type Box, openBeside } from "@repo/ui/phone/popover";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { errorToast, tellAs, tellNoticeAs, toast } from "@repo/ui/phone/toast";
import { WhenSheet } from "../ui/when-menu";
import { REMIND_TIMES, whenEntries } from "@repo/hooks/when-times";
import { ForwardPicker } from "./forward-picker";
import {
  MessageMenu,
  messageMenuEntries,
  type MessageMenuHandlers,
} from "./message-menu";
import { useReactionPicker } from "./reaction-picker";
import { BlockDialog, MuteSheet, TimeOutSheet } from "./moderation-sheets";
import { ReportSheet } from "./report-sheet";
import { copyText as copyToClipboard } from "@repo/ui/phone/copy";

/** What the open conversation lets the viewer do, beyond each message. */
export type MessageActionsInput = {
  channelId: string;
  viewerId: string | null;
  /** The loaded messages, which an open menu reads its message from live. */
  messages: readonly ChatMessage[];
  blockState: BlockState;
  /**
   * The member can post here (an edit authorizes as a post). In a thread
   * it is read per message, as web's thread pane reads it: the first
   * message edits as a channel post, a reply as a reply (#7667).
   */
  canPost: boolean | ((message: ChatMessage) => boolean);
  /** The member may stage a quote reply here, which is a post. */
  canReply: boolean;
  /** `channels:manage`, or `can_remove` between chapters. */
  canManage: boolean;
  isAuditLog: boolean;
  /** The member can react here: the menu's reactions row is drawn. */
  canReact: boolean;
  /** Its own messages are on the trailing side, and so are their menus. */
  bubbles: boolean;
  toggleReaction: (message: ChatMessage, emoji: string) => void;
  /**
   * Pins or unpins; `null` where nothing here is pinned: a thread's
   * replies (a thread's menu, #7590).
   */
  setPinned: ((messageId: string, pinned: boolean) => Promise<void>) | null;
  remove: (messageId: string) => Promise<void>;
  /**
   * Drops the viewer's own message while its photos are still going up
   * (#9543). Left out in a thread, whose reply waits for them.
   */
  discard?: (message: ChatMessage) => void;
  /** The read cursor's Mark unread (`useConversationReadCursor`). */
  markUnread: ((messageId: string) => void) | null;
  /**
   * Pushes a message's thread (#6979), or `null` where threads aren't
   * offered (`allowsThreads`): the menu's "Reply in a thread".
   */
  openThread?: ((message: ChatMessage) => void) | null;
  /**
   * Takes a message to the conversation picked for it (#7028), where it
   * waits above the composer; `null` where the screen can't stage one, and
   * the menu then has no Forward.
   */
  forwardTo?:
    ((target: ForwardTarget, destination: ForwardDestination) => void) | null;
  /**
   * Stages a reply to the message above the composer (#6990); `null` where
   * the screen can't, and the menu then has no Reply.
   */
  startReply?: ((message: ChatMessage) => void) | null;
  /**
   * Opens the viewer's own message for editing in the composer (#6990);
   * `null` where the screen can't, and the menu then has no Edit.
   */
  startEdit?: ((message: ChatMessage) => void) | null;
  /**
   * Today's other rows (#7590), each drawn only where it is given. The
   * conversation, for Mute's "in #channel", whether Time out and Mute reach
   * it (a DM is never timed out or muted), and what its menu leaves out
   * between chapters.
   */
  channel?: { name: string; type?: string | null };
  /** The member's permissions: Time out and Mute read `members:*`. */
  permissions?: readonly string[];
  /** Who is still in the chapter, for Block (`rosterMembership`). */
  isMember?: MemberLookup;
  /**
   * A member's name from the roster, for Mention, Block's row and the
   * forms' titles; a sender it can't name is "this member".
   */
  nameFor?: (userId: string) => string | null;
  /** A Block the API refused as "not a member": stop offering it for them. */
  onNotAMember?: (userId: string) => void;
  /**
   * Flag's write (#3921): `useChatChannel().flag`, or in a thread
   * `useThreadRowWrites().flag`, which writes the row where it lives.
   */
  flag?: (messageId: string, flag: ChatMessageFlag | null) => Promise<void>;
  /** `useChatChannel().removePreview` (#4806). */
  removePreview?: (messageId: string) => Promise<void>;
  /** Puts `@Name` in the draft; `null` where there is none to add to. */
  mention?: ((message: ChatMessage, name: string) => void) | null;
  /**
   * The channel's next meeting (#7689): the menu's "Add to agenda" puts
   * the message on it. Left out where there is none, and in a thread.
   */
  meeting?: ChannelMeetingEvent | null;
  /**
   * Closes a sign-up, a form or a Find a time before its deadline (#7590):
   * `useChatChannel().closeCard`, or the thread's own write. The menu's
   * Close row shows on a card its organizer may close (`closableCardKind`),
   * and asks first as today's card does. Left out, or `null`, where nothing
   * here takes answers (an archived conversation, the audit log).
   */
  closeCard?:
    ((messageId: string, kind: ClosableCardKind) => Promise<void>) | null;
};

/**
 * A conversation's message actions on the phone (#6978): the press-and-hold
 * menu, the emoji picker its reactions row opens, the report sheet and the
 * delete question, wired once to today's plumbing. The rows, their order
 * and words are web's (`messageMenuRows`); what they do runs through the
 * same hooks and chat-core actions web's menu calls, so the outbox and
 * realtime are untouched.
 *
 * Reply and Edit hand the message to the screen, which stages it above the
 * new composer (#6990), as web's conversation does. Reply in a thread pushes
 * the thread screen (4c, #6979). Remind me (#7038) opens its times in the
 * menu's own place, where web opens a submenu, and "Pick a day and time"
 * opens web's dialog as a form; only the viewer ever sees their reminders.
 * Forward asks only where (`forward-picker.tsx`, #7028) and hands the
 * message and the conversation picked to the screen. Copy Image (#8634)
 * copies the photo held, or a message's only one. Save to Photos (#7567)
 * saves a photo message's photos to the camera roll after Copy text, as
 * today's long-press does, and says how it went in a toast. Close sign-ups,
 * Close form and Close Find a time (#7590) ask first, in today's words, then
 * close the card early through `closeCard`. Close poll waits for the poll
 * card and its plus (4f, 4g). The thread screen opens this menu too
 * (#7590), without Reply, pins or Mark unread, and with Edit, Forward and
 * Flag through the thread's own writes (#7667), as web's thread pane.
 *
 * Today's other rows came over in #7590, each where its input is given:
 * Flag opens its choices in the menu's place, Mention puts `@Name` in
 * the draft, the GIF star keeps a GIF for the picker, Remove preview takes
 * the sender's link card off, and Time out, Mute and Block on someone
 * else's message open `moderation-sheets.tsx`.
 */
export function useMessageActions(input: MessageActionsInput): {
  /**
   * Opens the menu beside the message's `row`; `fileId` is the file it was
   * held on (#8634).
   */
  openActions: (
    message: ChatMessage,
    row: View | null,
    fileId?: string,
  ) => void;
  /** A message is held: its menu is open, or waits for the keyboard to go. */
  held: boolean;
  /** The held message is measured, so the conversation stays as it is. */
  heldStill: boolean;
  /** The conversation's place while it is held (`HeldConversation`). */
  heldShift: SharedValue<number>;
  /** Opens the tall emoji picker on a message: the chips' + (#6967). */
  pickReaction: (messageId: string) => void;
  node: ReactNode;
} {
  const {
    channelId,
    viewerId,
    messages,
    blockState,
    canPost,
    canReply,
    canManage,
    isAuditLog,
    canReact,
    bubbles,
    toggleReaction,
    setPinned,
    remove,
    discard,
    markUnread,
    openThread,
    forwardTo,
    startReply,
    startEdit,
    channel,
    permissions,
    isMember,
    nameFor,
    onNotAMember,
    flag,
    removePreview,
    mention,
    meeting = null,
    closeCard = null,
  } = input;
  const between = !!channel && isBetweenChapters(channel);
  const { add: addToAgenda } = useMessageToAgenda({
    channelId,
    meeting,
    toast,
  });
  const timeOutHere =
    !!channel && timeOutOfferedIn(can("members:timeout", permissions), channel);
  const muteHere =
    !!channel && muteOfferedIn(can("members:mute", permissions), channel);
  const [timingOut, setTimingOut] = useState<ModerationTarget | null>(null);
  const [muting, setMuting] = useState<MuteTarget | null>(null);
  const [blocking, setBlocking] = useState<ModerationTarget | null>(null);
  // The GIF star, where GIFs are set up (#5772).
  const { available: gifsOn, provider: gifProvider } = useGifAvailability();
  const gifs = useMemo(
    () => ({ available: gifsOn, provider: gifProvider }),
    [gifsOn, gifProvider],
  );
  const { isStarred } = useGifFavorites(gifsOn);
  const toggleGif = useToggleMessageGifFavorite((error, { starred }) =>
    errorToast({
      line: toastLine(
        starred ? GIF_FAVORITE_FAILED.add : GIF_FAVORITE_FAILED.remove,
        error.message,
      ),
      track: "message-actions: toast line",
    }),
  ).mutate;
  const [actingId, setActingId] = useState<string | null>(null);
  // Where the held message is, once its row is measured, and how far the
  // conversation has moved to make room for its menu.
  const [placed, setPlaced] = useState<{ id: string; box: Box } | null>(null);
  const heldAt = placed && placed.id === actingId ? placed.box : null;
  const heldShift = useSharedValue(0);
  // When it was held, for how long its menu took to show.
  const pressed = useRef({ at: 0, keyboard: false });
  // The file the menu was held open from: a photo is what Copy Image copies
  // (#8634).
  const [actingFileId, setActingFileId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  // The card whose Close row was picked, while its question is open.
  const [closing, setClosing] = useState<{
    id: string;
    kind: ClosableCardKind;
    question: CloseCardQuestion;
  } | null>(null);
  // The message Forward was picked on, while its picker asks where.
  const [forwarding, setForwarding] = useState<ForwardTarget | null>(null);
  // The message Remind me's own day and time is open for.
  const [reminding, setReminding] = useState<string | null>(null);
  const remind = useRemindMe(sayReminder);

  const find = useCallback(
    (id: string | null) =>
      id ? (messages.find((message) => message.id === id) ?? null) : null,
    [messages],
  );
  const acting = find(actingId);
  // Save to Photos (#7567): the open message's photos, read only once its
  // menu is open, and only for a message that carries files. The new
  // timeline doesn't draw a message's photos yet, so this read is its own.
  const actingFiles = useMessageAttachments(
    channelId,
    acting?.id ?? "",
    !!acting && acting._status === "confirmed" && acting.attachment_count > 0,
    { refetchOnMount: false },
  );
  const actingPhotos = useMemo(
    () => (actingFiles.data ? viewerImages(actingFiles.data) : []),
    [actingFiles.data],
  );

  // The pick rule and the tall picker, shared with the chips' + (#6967).
  const picker = useReactionPicker({ messages, viewerId, toggleReaction });
  const { reactWith } = picker;

  const menu = useMemo(() => {
    if (!acting) return NO_MENU;
    if (canStopSending(acting)) {
      const words = copyableText(acting);
      return messageMenuEntries(SENDING_MENU_ROWS, {
        copyText: words ? () => copyWords(words) : undefined,
        delete: discard ? () => discard(acting) : undefined,
      });
    }
    // The rules web's menu reads too (#6997): what the message offers, the
    // masked Copy text (a forward's copy is copied only where the block
    // list clears its author, as its card draws it, #4864) and the rows'
    // shared conditions.
    const base = messageMenuInputFor(acting, viewerId, {
      // Only Block reads it.
      isMember: isMember ?? (() => null),
      canReply,
      canPost: typeof canPost === "function" ? canPost(acting) : canPost,
      canManageChannel: canManage,
      inAuditLog: isAuditLog,
      blockState,
      threads: !!openThread,
      // The phone's place for it: after Reply in thread (R6Phones).
      forwardIn: "main",
      between,
    });
    const { actions, copyText } = base;
    if (!actions.canOpen) return NO_MENU;
    // The rules web's menu reads too (`@repo/chat-core/message-extras`).
    const name = nameFor ? resolveAuthorName(acting, nameFor) : null;
    const target = senderTarget(acting, name);
    const starrable = starrableGif(acting, blockState, viewerId, gifs);
    const starred = starrable ? isStarred(starrable.id) : false;
    // Web's rule (`use-message-menu.tsx`): its organizer, on a card still open.
    const closable = closeCard
      ? closableCardKind(acting, viewerId, new Date().getTime(), canManage)
      : null;
    const photo = acting.is_deleted
      ? null
      : photoToCopy(actingPhotos, actingFileId);
    const rows = messageMenuRows({
      ...base.rows,
      canCopyImage: photo !== null,
      // A build without the media library draws no Save (`canSavePhotos`).
      canSavePhotos:
        !acting.is_deleted && actingPhotos.length > 0 && canSavePhotos(),
      // Each row only where this screen gave its handler.
      canPin: !!setPinned && base.rows.canPin,
      canMarkUnread: !!markUnread && base.rows.canMarkUnread,
      // Web's rule (`canAddMessageToAgenda`), read as the menu opens.
      canAddToAgenda: canAddMessageToAgenda(
        meeting,
        new Date(),
        acting,
        copyText,
      ),
      closeCard: closable,
      canFlag:
        !!flag && canFlagMessage(acting, viewerId, canManage, isAuditLog),
      canMention:
        !!mention && canMentionSender(acting, viewerId, name, actions.canReply),
      gifFavorite: starrable ? (starred ? "remove" : "add") : null,
      canRemovePreview: !!removePreview && actions.canRemovePreview,
      canTimeOut: !!target && canTimeOutSender(acting, viewerId, timeOutHere),
      canMute: !!target && canMuteSender(acting, viewerId, muteHere),
      canBlock: !!target && actions.canBlock,
    });
    const id = acting.id;
    const failed = (title: string) => (error: unknown) =>
      errorToast({
        line: failureLine(error, title),
        track: "message-actions: toast line",
      });
    const on: MessageMenuHandlers = {
      reply: startReply ? () => startReply(acting) : undefined,
      edit: startEdit ? () => startEdit(acting) : undefined,
      replyInThread: openThread ? () => openThread(acting) : undefined,
      copyText: copyText ? () => copyWords(copyText) : undefined,
      copyImage: photo ? () => void copyImage(photo) : undefined,
      savePhotos: () => void savePhotosOf(acting, actingPhotos),
      pin: () =>
        void setPinned?.(id, true).catch(failed(MESSAGE_ACTION_FAILED.pin)),
      unpin: () =>
        void setPinned?.(id, false).catch(failed(MESSAGE_ACTION_FAILED.unpin)),
      addToAgenda: () => addToAgenda(acting, copyText),
      markUnread: () => markUnread?.(id),
      forward: forwardTo
        ? () =>
            setForwarding(
              forwardTargetOf(acting, true, blockState, viewerId) ?? null,
            )
        : undefined,
      copyLink: () =>
        copyToClipboard(
          messageLinkUrl(webAppOrigin(), { channelId, messageId: id }),
          MESSAGE_MENU_WORDS.linkCopied,
          "Copy message link",
        ),
      report: () => setReportingId(id),
      delete: () => setDeleting(id),
      mention: mention && name ? () => mention(acting, name) : undefined,
      favoriteGif: starrable
        ? () => toggleGif({ messageId: id, gif: starrable, starred: true })
        : undefined,
      unfavoriteGif: starrable
        ? () => toggleGif({ messageId: id, gif: starrable, starred: false })
        : undefined,
      removePreview: removePreview
        ? () =>
            void removePreview(id).catch(
              failed(MESSAGE_ACTION_FAILED.removePreview),
            )
        : undefined,
      timeOut: target ? () => setTimingOut(target) : undefined,
      mute:
        target && channel
          ? () =>
              setMuting({
                ...target,
                channel: { id: channelId, name: channel.name },
              })
          : undefined,
      block: target ? () => setBlocking(target) : undefined,
    };
    if (closable) {
      const close = () =>
        setClosing({
          id,
          kind: closable,
          question: closeCardQuestion(acting, closable, new Date().getTime()),
        });
      on.closeSignup = close;
      on.closeForm = close;
      on.closeFindTime = close;
    }
    // Flag's choices (#3921): Important first, the one it has ticked
    // (choosing it again takes it off, as today), then Remove flag.
    const current = acting.flag ?? null;
    const pickFlag = (next: ChatMessageFlag | null) =>
      void flag?.(id, next).catch(failed(MESSAGE_ACTION_FAILED.flag));
    const flags = flagChoices(current, isAuditLog).map((choice): MenuEntry =>
      choice === "separator"
        ? choice
        : {
            label:
              choice.kind === "remove"
                ? MESSAGE_MENU_WORDS.removeFlag
                : choice.label,
            track: "message-actions: remove flag",
            icon: choice.kind === "remove" ? "close" : "flags",
            checked: choice.kind === "flag" ? choice.checked : undefined,
            onSelect: () => pickFlag(flagPicked(current, choice)),
          },
    );
    return messageMenuEntries(rows, on, {
      labels: {
        savePhotos: savePhotosLabel(
          { app: "phone", place: CAMERA_ROLL_NAME },
          actingPhotos.length,
        ),
        block: blockActionLabel(name),
      },
      submenus: {
        flag: flags,
        remindMe: whenEntries({
          times: REMIND_TIMES,
          opened: new Date(),
          onPick: (at) => remind(id, at),
          onOwn: () => setReminding(id),
        }),
      },
    });
  }, [
    acting,
    actingPhotos,
    actingFileId,
    viewerId,
    canReply,
    canPost,
    canManage,
    isAuditLog,
    between,
    blockState,
    setPinned,
    discard,
    markUnread,
    openThread,
    forwardTo,
    startReply,
    startEdit,
    channelId,
    channel,
    isMember,
    nameFor,
    flag,
    removePreview,
    mention,
    gifs,
    isStarred,
    toggleGif,
    timeOutHere,
    muteHere,
    meeting,
    addToAgenda,
    closeCard,
    remind,
  ]);

  const closeMenu = useCallback(() => {
    setActingId(null);
    setPlaced(null);
  }, []);
  // Someone else can delete the held message, and its menu goes with it. The
  // conversation is drawn again only once nothing is held, so it is let go.
  if (actingId && menu.tiles.length + menu.entries.length === 0) closeMenu();

  const node = (
    <>
      {acting && heldAt ? (
        <MessageMenu
          message={heldAt}
          shift={heldShift}
          tiles={menu.tiles}
          entries={menu.entries}
          onShown={() => {
            const { at, keyboard } = pressed.current;
            captureUiEvent("message-menu-shown", {
              ms: Math.round(performance.now() - at),
              keyboard,
            });
          }}
          trailing={bubbles && acting.sender_id === viewerId}
          onClose={closeMenu}
          reactions={
            canReact && acting._status === "confirmed"
              ? {
                  mine: (emoji) => !reactionPick(acting, emoji, viewerId).adds,
                  onReact: (emoji) => reactWith(acting, emoji),
                  onMore: () => picker.open(acting.id),
                }
              : null
          }
        />
      ) : null}
      {picker.node}
      <TimeOutSheet target={timingOut} onClose={() => setTimingOut(null)} />
      <MuteSheet target={muting} onClose={() => setMuting(null)} />
      <BlockDialog
        target={blocking}
        onClose={() => setBlocking(null)}
        onNotAMember={onNotAMember}
        met={between ? { channelId } : null}
      />
      <WhenSheet
        open={reminding !== null}
        times={REMIND_TIMES}
        onPick={(at) => {
          if (reminding) return remind(reminding, at);
        }}
        onClose={() => setReminding(null)}
      />
      <ReportSheet
        messageId={reportingId}
        onClose={() => setReportingId(null)}
      />
      <ForwardPicker
        open={forwarding !== null}
        viewerId={viewerId}
        onPick={(destination) => {
          if (forwarding) forwardTo?.(forwarding, destination);
        }}
        onClose={() => setForwarding(null)}
      />
      <Dialog
        open={closing !== null}
        track="message-actions: close card title"
        title={closing?.question.title ?? ""}
        line={closing?.question.body ?? ""}
        onClose={() => setClosing(null)}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={() => setClosing(null)}
            />
            <Button
              variant="main"
              track="message-actions: close card confirm"
              label={closing?.question.confirm ?? ""}
              onPress={() => {
                const card = closing;
                setClosing(null);
                // Pessimistic, as Delete: the card shows Closed when the
                // server's row does, and a refusal says so.
                if (card && closeCard) {
                  void closeCard(card.id, card.kind).catch((error: unknown) =>
                    errorToast({
                      line: failureLine(error, card.question.failed),
                    }),
                  );
                }
              }}
            />
          </>
        }
      />
      <Dialog
        open={deleting !== null}
        title={DELETE_MESSAGE_CONFIRM_TITLE}
        line={DELETE_MESSAGE_CONFIRM_BODY}
        onClose={() => setDeleting(null)}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={() => setDeleting(null)}
            />
            <Button
              variant="danger"
              label={DELETE_MESSAGE_CONFIRM_LABEL}
              onPress={() => {
                const id = deleting;
                setDeleting(null);
                // Pessimistic, per `spec/ui/resilience/`: the tombstone lands
                // when the server's row does, and a refusal says so.
                if (id) {
                  void remove(id).catch((error: unknown) =>
                    errorToast({
                      line: failureLine(error, DELETE_MESSAGE_FAILED_TITLE),
                    }),
                  );
                }
              }}
            />
          </>
        }
      />
    </>
  );

  return {
    openActions: useCallback(
      (message: ChatMessage, row: View | null, fileId?: string) => {
        const { id } = message;
        pressed.current = {
          at: performance.now(),
          keyboard: Keyboard.isVisible(),
        };
        setActingId(id);
        setActingFileId(fileId ?? null);
        // Measured on the press itself. Waiting for the row to be drawn as
        // held first drew the whole conversation, which a member could feel.
        openBeside(row, (box) => setPlaced({ id, box }));
      },
      [],
    ),
    held: acting !== null,
    heldShift,
    heldStill: acting !== null && heldAt !== null,
    pickReaction: picker.open,
    node,
  };
}

/**
 * Saves a message's photos to the camera roll from its menu (#7567), as
 * Save to Photos does on today's long-press (`SavePhotosRow`): the menu
 * closes on the press, so a toast says how it went ("Saved to Photos"). A
 * photo without a capture time of its own is dated from when the message
 * was sent (`savePhotos`' `sentAt`). Photos access refused for good offers
 * Settings; a no just now says nothing.
 */
async function savePhotosOf(
  message: ChatMessage,
  photos: readonly ViewerImage[],
): Promise<void> {
  // A second press while this message's save runs does nothing, as
  // `useSavePhotos` holds it: two runs would put every photo in twice.
  if (savingMessages.has(message.id)) return;
  savingMessages.add(message.id);
  try {
    await savePhotosNow(message, photos);
  } finally {
    savingMessages.delete(message.id);
  }
}

/** On a message whose photos are still going up (`canStopSending`). */
const SENDING_MENU_ROWS: Parameters<typeof messageMenuEntries>[0] = {
  main: ["copyText"],
  rare: [],
  last: ["delete"],
};

const copyWords = (words: string) =>
  copyToClipboard(words, MESSAGE_MENU_WORDS.copied, "Copy message");

/** The messages whose photos are saving from a menu now. */
const savingMessages = new Set<string>();
/** When a reminder will come, or why it couldn't be set. */
const sayReminder = tellNoticeAs("message-actions: reminder");

async function savePhotosNow(
  message: ChatMessage,
  photos: readonly ViewerImage[],
): Promise<void> {
  const outcome = await savePhotos(
    photos.map((photo) => ({
      id: photo.id,
      url: photo.url,
      filename: photo.filename,
      contentType: photo.contentType,
      sentAt: message.created_at,
    })),
  );
  if (outcome.kind === "blocked") offerPhotosSettings();
  tellSave(outcome, tellAs("message-actions: line"));
}

const NO_MENU = { tiles: [], entries: [] };

/** What a toast says when a row's write is refused, then the reason. */
const MESSAGE_ACTION_FAILED = {
  pin: "Couldn't pin message",
  unpin: "Couldn't unpin message",
  flag: "Couldn't change the flag",
  removePreview: "Couldn't remove the preview",
} as const;

import { type ReactNode, useCallback, useMemo, useState } from "react";
import { blockActionLabel } from "@repo/chat-core/block-copy";
import { withForwardedMasked, type BlockState } from "@repo/chat-core/blocks";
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
  DELETE_MESSAGE_CONFIRM_BODY,
  DELETE_MESSAGE_CONFIRM_LABEL,
  DELETE_MESSAGE_CONFIRM_TITLE,
  canChangeMessagePin,
  copyableText,
  isOwnMessage,
  messageActionsFor,
  opensThread,
  type MemberLookup,
} from "@repo/chat-core/message-actions";
import { viewerImages, type ViewerImage } from "@repo/chat-core/attachments";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import {
  CLOSE_CARD_QUESTION,
  closableCardKind,
  messageMenuRows,
  savePhotosLabel,
} from "@repo/chat-core/message-menu";
import { reactionPick } from "@repo/chat-core/reaction-spelling";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useBookmarkMessage,
  useBookmarkedMessageIds,
  useGifAvailability,
  useGifFavorites,
  resolveAuthorName,
  useMessageAttachments,
  useToggleMessageGifFavorite,
  useUnbookmarkMessage,
} from "@repo/hooks";
import {
  canAddMessageToAgenda,
  useMessageToAgenda,
  type ChannelMeetingEvent,
} from "@repo/hooks/channel-meeting";
import { errorCopy } from "@repo/hooks/error-copy";
import type { ForwardDestination } from "@repo/hooks/forward-destinations";
import {
  reminderSetDescription,
  useSetMessageReminder,
} from "@repo/hooks/use-message-reminders";
import {
  can,
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  messageLinkUrl,
  type ChatMessageFlag,
} from "@repo/validation";
import { DELETE_MESSAGE_FAILED_TITLE } from "@/lib/chat/confirm-delete-message";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { CAMERA_ROLL_NAME, canSavePhotos, savePhotos } from "@/lib/save-photos";
import { offerPhotosSettings, saveMessage } from "@/lib/use-save-photos";
import { Button } from "../ui/button";
import { copyText as copyToClipboard } from "../ui/copy";
import { Dialog } from "../ui/dialog";
import { MenuSheet, type MenuEntry } from "../ui/menu";
import { toast, toastLine } from "../ui/toast";
import { ForwardPicker } from "./forward-picker";
import {
  MessageSheet,
  messageSheetEntries,
  type MessageSheetHandlers,
} from "./message-sheet";
import { useReactionPicker } from "./reaction-picker";
import {
  BlockDialog,
  MuteSheet,
  TimeOutSheet,
  type BlockTarget,
  type ModerationTarget,
  type MuteTarget,
} from "./moderation-sheets";
import { RemindSheet, RemindTimesSheet } from "./remind-sheet";
import { ReportSheet } from "./report-sheet";

/** What the open conversation lets the viewer do, beyond each message. */
export type MessageActionsInput = {
  channelId: string;
  viewerId: string | null;
  /** The loaded messages, which an open sheet reads its message from live. */
  messages: readonly ChatMessage[];
  blockState: BlockState;
  /** The member can post here (an edit authorizes as a post). */
  canPost: boolean;
  /** `channelAllowsReplies` for the channel. */
  canReply: boolean;
  /** The member holds `channels:manage`. */
  canManage: boolean;
  isAuditLog: boolean;
  /** The member can react here: the sheet's reactions row is drawn. */
  canReact: boolean;
  toggleReaction: (message: ChatMessage, emoji: string) => void;
  /**
   * Pins or unpins; `null` where nothing here is pinned: a thread's
   * replies (a thread's sheet, #7590).
   */
  setPinned: ((messageId: string, pinned: boolean) => Promise<void>) | null;
  remove: (messageId: string) => Promise<void>;
  /** The read cursor's Mark unread (`useConversationReadCursor`). */
  markUnread: ((messageId: string) => void) | null;
  /**
   * Pushes a message's thread (#6979), or `null` where threads aren't
   * offered (`channelAllowsThreads`): the sheet's "Reply in a thread".
   */
  openThread?: ((message: ChatMessage) => void) | null;
  /**
   * Takes a message to the conversation picked for it (#7028), where it
   * waits above the composer; `null` where the screen can't stage one, and
   * the sheet then has no Forward.
   */
  forwardTo?:
    ((target: ForwardTarget, destination: ForwardDestination) => void) | null;
  /**
   * Stages a reply to the message above the composer (#6990); `null` where
   * the screen can't, and the sheet then has no Reply.
   */
  startReply?: ((message: ChatMessage) => void) | null;
  /**
   * Opens the viewer's own message for editing in the composer (#6990);
   * `null` where the screen can't, and the sheet then has no Edit.
   */
  startEdit?: ((message: ChatMessage) => void) | null;
  /**
   * Today's other rows (#7590), each drawn only where it is given. The
   * conversation, for Mute's "in #channel" and whether Time out and Mute
   * reach it (a DM is never timed out or muted).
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
  /** `useChatChannel().flag`: Flag's write (#3921). */
  flag?: (messageId: string, flag: ChatMessageFlag | null) => Promise<void>;
  /** `useChatChannel().removePreview` (#4806). */
  removePreview?: (messageId: string) => Promise<void>;
  /** Puts `@Name` in the draft; `null` where there is none to add to. */
  mention?: ((message: ChatMessage, name: string) => void) | null;
  /**
   * The channel's next meeting (#7689): the sheet's "Add to agenda" puts
   * the message on it. Left out where there is none, and in a thread.
   */
  meeting?: ChannelMeetingEvent | null;
  /**
   * Closes a sign-up, a form or a Find a time before its deadline (#7590):
   * `useChatChannel().closeCard`, or the thread's own write. The sheet's
   * Close row shows on a card its organizer may close (`closableCardKind`),
   * and asks first as today's card does. Left out, or `null`, where nothing
   * here takes answers (an archived conversation, the audit log).
   */
  closeCard?:
    ((messageId: string, kind: ClosableCardKind) => Promise<void>) | null;
};

/**
 * A conversation's message actions on the phone (#6978): the press-and-hold
 * sheet, the emoji picker its reactions row opens, the report sheet and the
 * delete question, wired once to today's plumbing. The rows, their order
 * and words are web's (`messageMenuRows`); what they do runs through the
 * same hooks and chat-core actions web's menu calls, so the outbox and
 * realtime are untouched.
 *
 * Reply and Edit hand the message to the screen, which stages it above the
 * new composer (#6990), as web's conversation does. Reply in a thread pushes
 * the thread screen (4c, #6979). Remind me (#7038) opens its times in a
 * sheet of their own, where web opens a submenu, and "Pick a day and time"
 * opens web's dialog as a sheet; only the viewer ever sees their reminders.
 * Forward asks only where (`forward-picker.tsx`, #7028) and hands the
 * message and the conversation picked to the screen. Save to Photos (#7567)
 * saves a photo message's photos to the camera roll after Copy text, as
 * today's long-press does, and says how it went in a toast. Close sign-ups,
 * Close form and Close Find a time (#7590) ask first, in today's words, then
 * close the card early through `closeCard`. Close poll waits for the poll
 * card and its plus (4f, 4g). The thread screen opens this sheet too
 * (#7590), without Reply, pins or Mark unread; its Edit, Forward and Flag
 * wait for the thread's own writes (#7667).
 *
 * Today's other rows came over in #7590, each where its input is given:
 * Flag opens its choices in a sheet of their own, Mention puts `@Name` in
 * the draft, the GIF star keeps a GIF for the picker, Remove preview takes
 * the sender's link card off, and Time out, Mute and Block on someone
 * else's message open `moderation-sheets.tsx`.
 */
export function useMessageActions(input: MessageActionsInput): {
  openActions: (message: ChatMessage) => void;
  /** The message whose sheet is open, lit above it. */
  heldId: string | null;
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
    toggleReaction,
    setPinned,
    remove,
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
  const { add: addToAgenda } = useMessageToAgenda({
    channelId,
    meeting,
    toast,
  });
  const timeOutHere =
    !!channel && timeOutOfferedIn(can("members:timeout", permissions), channel);
  const muteHere =
    !!channel && muteOfferedIn(can("members:mute", permissions), channel);
  // Flag's choices, in a sheet of their own as Remind me's times are.
  const [flagging, setFlagging] = useState<string | null>(null);
  const [timingOut, setTimingOut] = useState<ModerationTarget | null>(null);
  const [muting, setMuting] = useState<MuteTarget | null>(null);
  const [blocking, setBlocking] = useState<BlockTarget | null>(null);
  // The GIF star, where GIFs are set up (#5772).
  const { available: gifsOn, provider: gifProvider } = useGifAvailability();
  const gifs = useMemo(
    () => ({ available: gifsOn, provider: gifProvider }),
    [gifsOn, gifProvider],
  );
  const { isStarred } = useGifFavorites(gifsOn);
  const toggleGif = useToggleMessageGifFavorite((error, { starred }) =>
    toast({
      line: toastLine(
        starred ? GIF_FAVORITE_FAILED.add : GIF_FAVORITE_FAILED.remove,
        error.message,
      ),
    }),
  ).mutate;
  const [actingId, setActingId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  // The card whose Close row was picked, while its question is open.
  const [closing, setClosing] = useState<{
    id: string;
    kind: ClosableCardKind;
  } | null>(null);
  // The message Forward was picked on, while its picker asks where.
  const [forwarding, setForwarding] = useState<ForwardTarget | null>(null);
  // Remind me: the message, and whether its times or its own day and time
  // is open.
  const [reminding, setReminding] = useState<{
    id: string;
    step: "times" | "pick";
  } | null>(null);
  const setReminder = useSetMessageReminder().mutate;
  const remind = useCallback(
    (messageId: string, at: Date) =>
      setReminder(
        { messageId, remindAt: at },
        {
          onSuccess: () => toast({ line: reminderSetDescription(at) }),
          onError: (error) => toast({ line: errorCopy(error) }),
        },
      ),
    [setReminder],
  );
  const saved = useBookmarkedMessageIds();
  const bookmark = useBookmarkMessage().mutateAsync;
  const unbookmark = useUnbookmarkMessage().mutateAsync;

  const find = useCallback(
    (id: string | null) =>
      id ? (messages.find((message) => message.id === id) ?? null) : null,
    [messages],
  );
  const acting = find(actingId);
  // Save to Photos (#7567): the open message's photos, read only once its
  // sheet is open, and only for a message that carries files. The new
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

  const entries = useMemo(() => {
    if (!acting) return [];
    const actions = messageActionsFor(acting, viewerId, {
      // Only Block reads it.
      isMember: isMember ?? (() => null),
      canReply,
      canPost,
      canManageChannel: canManage,
      inAuditLog: isAuditLog,
    });
    if (!actions.canOpen) return [];
    // A forward's copy is copied only where the block list clears its
    // author, as its card draws it (#4864).
    const copyText = copyableText(
      withForwardedMasked(acting, blockState, viewerId),
    );
    const own = isOwnMessage(acting, viewerId);
    // The rules web's menu reads too (`@repo/chat-core/message-extras`).
    const name = nameFor ? resolveAuthorName(acting, nameFor) : null;
    const target = senderTarget(acting, name, isMember ?? (() => null));
    const starrable = starrableGif(acting, blockState, viewerId, gifs);
    const starred = starrable ? isStarred(starrable.id) : false;
    // Web's rule (`conversation.tsx`): its organizer, on a card still open.
    const closable = closeCard
      ? closableCardKind(acting, viewerId, new Date().getTime(), canManage)
      : null;
    const rows = messageMenuRows({
      own,
      actions,
      canCopyText: !!copyText,
      // A build without the media library draws no Save (`canSavePhotos`).
      canSavePhotos:
        !acting.is_deleted && actingPhotos.length > 0 && canSavePhotos(),
      saved: saved.has(acting.id),
      canPin: !!setPinned && canChangeMessagePin(acting, canManage, isAuditLog),
      pinned: !!acting.is_pinned,
      // The unread count never counts the viewer's own, an imported row or
      // a blocked member's, so moving the cursor there would change nothing.
      canMarkUnread:
        !!markUnread && actions.canReport && acting.kind !== "imported",
      canCopyLink: !acting.thread_root_id,
      // Web's condition (`conversation.tsx`): where threads are offered.
      canThread: !!openThread && opensThread(acting),
      // Web's condition (`conversation.tsx`): a message that is still there.
      // A deleted one has no sheet today (`canOpenMessageActions`), so this
      // only holds the two apps to one rule if that ever changes.
      canRemind: !acting.is_deleted,
      // Web's rule (`canAddMessageToAgenda`), read as the sheet opens.
      canAddToAgenda: canAddMessageToAgenda(
        meeting,
        new Date(),
        acting,
        copyText,
      ),
      canClosePoll: false,
      closeCard: closable,
      canForward: actions.canForward,
      // The phone's place for it: after Reply in thread (R6Phones).
      forwardIn: "main",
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
      toast({ line: toastLine(title, errorCopy(error)) });
    const copy = (text: string, done: string) => copyToClipboard(text, done);
    const on: MessageSheetHandlers = {
      reply: startReply ? () => startReply(acting) : undefined,
      edit: startEdit ? () => startEdit(acting) : undefined,
      replyInThread: openThread ? () => openThread(acting) : undefined,
      copyText: copyText
        ? () => copy(copyText, MESSAGE_MENU_WORDS.copied)
        : undefined,
      savePhotos: () => void savePhotosOf(acting, actingPhotos),
      save: () => void bookmark(id).catch(failed(MESSAGE_ACTION_FAILED.save)),
      unsave: () =>
        void unbookmark(id).catch(failed(MESSAGE_ACTION_FAILED.unsave)),
      pin: () =>
        void setPinned?.(id, true).catch(failed(MESSAGE_ACTION_FAILED.pin)),
      unpin: () =>
        void setPinned?.(id, false).catch(failed(MESSAGE_ACTION_FAILED.unpin)),
      remindMe: () => setReminding({ id, step: "times" }),
      addToAgenda: () => addToAgenda(acting, copyText),
      markUnread: () => markUnread?.(id),
      forward: forwardTo
        ? () =>
            setForwarding(
              forwardTargetOf(acting, true, blockState, viewerId) ?? null,
            )
        : undefined,
      copyLink: () =>
        copy(
          messageLinkUrl(webAppOrigin(), { channelId, messageId: id }),
          MESSAGE_MENU_WORDS.linkCopied,
        ),
      report: () => setReportingId(id),
      delete: () => setDeleting(id),
      flag: () => setFlagging(id),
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
      const close = () => setClosing({ id, kind: closable });
      on.closeSignup = close;
      on.closeForm = close;
      on.closeFindTime = close;
    }
    return messageSheetEntries(rows, on, {
      savePhotos: savePhotosLabel(
        { app: "phone", place: CAMERA_ROLL_NAME },
        actingPhotos.length,
      ),
      block: blockActionLabel(name),
    });
  }, [
    acting,
    actingPhotos,
    viewerId,
    canReply,
    canPost,
    canManage,
    isAuditLog,
    blockState,
    saved,
    bookmark,
    unbookmark,
    setPinned,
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
  ]);

  // Flag's choices (#3921): Important first, the one it has ticked
  // (choosing it again takes it off, as today), then Remove flag.
  const flagged = find(flagging);
  const flagEntries = useMemo((): MenuEntry[] => {
    if (!flagged || !flag) return [];
    const current = flagged.flag ?? null;
    const pick = (next: ChatMessageFlag | null) =>
      void flag(flagged.id, next).catch((error: unknown) =>
        toast({
          line: toastLine(MESSAGE_ACTION_FAILED.flag, errorCopy(error)),
        }),
      );
    return flagChoices(current, isAuditLog).map((choice): MenuEntry =>
      choice === "separator"
        ? choice
        : {
            label:
              choice.kind === "remove"
                ? MESSAGE_MENU_WORDS.removeFlag
                : choice.label,
            icon: choice.kind === "remove" ? "close" : "flags",
            checked: choice.kind === "flag" ? choice.checked : undefined,
            onSelect: () => pick(flagPicked(current, choice)),
          },
    );
  }, [flagged, flag, isAuditLog]);

  const closeSheet = useCallback(() => setActingId(null), []);

  const node = (
    <>
      <MessageSheet
        open={acting !== null && entries.length > 0}
        entries={entries}
        onClose={closeSheet}
        reactions={
          acting && canReact
            ? {
                mine: (emoji) => !reactionPick(acting, emoji, viewerId).adds,
                onReact: (emoji) => reactWith(acting, emoji),
                onMore: () => picker.open(acting.id),
              }
            : null
        }
      />
      {picker.node}
      <MenuSheet
        open={flagEntries.length > 0}
        entries={flagEntries}
        onClose={() => setFlagging(null)}
        title={MESSAGE_MENU_WORDS.flag}
        label={MESSAGE_MENU_WORDS.flag}
        height="short"
      />
      <TimeOutSheet target={timingOut} onClose={() => setTimingOut(null)} />
      <MuteSheet target={muting} onClose={() => setMuting(null)} />
      <BlockDialog
        target={blocking}
        onClose={() => setBlocking(null)}
        onNotAMember={onNotAMember}
      />
      <RemindTimesSheet
        open={reminding?.step === "times"}
        onClose={() => setReminding(null)}
        onRemind={(at) => {
          if (reminding) remind(reminding.id, at);
        }}
        // The sheet closes itself as a row is pressed, so the message is
        // read from this render, not from the state it has just cleared.
        onPick={() => {
          if (reminding) setReminding({ id: reminding.id, step: "pick" });
        }}
      />
      <RemindSheet
        open={reminding?.step === "pick"}
        onClose={() => setReminding(null)}
        onPick={(at) => {
          if (reminding) remind(reminding.id, at);
          setReminding(null);
        }}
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
        title={closing ? CLOSE_CARD_QUESTION[closing.kind].title : ""}
        line={closing ? CLOSE_CARD_QUESTION[closing.kind].body : ""}
        onClose={() => setClosing(null)}
        actions={
          <>
            <Button
              variant="quiet"
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setClosing(null)}
            />
            <Button
              variant="main"
              size="base"
              label={closing ? CLOSE_CARD_QUESTION[closing.kind].confirm : ""}
              onPress={() => {
                const card = closing;
                setClosing(null);
                // Pessimistic, as Delete: the card shows Closed when the
                // server's row does, and a refusal says so.
                if (card && closeCard) {
                  void closeCard(card.id, card.kind).catch((error: unknown) =>
                    toast({
                      line: toastLine(
                        CLOSE_CARD_QUESTION[card.kind].failed,
                        errorCopy(error),
                      ),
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
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setDeleting(null)}
            />
            <Button
              variant="danger"
              size="base"
              label={DELETE_MESSAGE_CONFIRM_LABEL}
              onPress={() => {
                const id = deleting;
                setDeleting(null);
                // Pessimistic, per `spec/ui/resilience/`: the tombstone lands
                // when the server's row does, and a refusal says so.
                if (id) {
                  void remove(id).catch((error: unknown) =>
                    toast({
                      line: toastLine(
                        DELETE_MESSAGE_FAILED_TITLE,
                        errorCopy(error),
                      ),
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
      (message: ChatMessage) => setActingId(message.id),
      [],
    ),
    heldId: acting ? actingId : null,
    pickReaction: picker.open,
    node,
  };
}

/**
 * Saves a message's photos to the camera roll from its sheet (#7567), as
 * Save to Photos does on today's long-press (`SavePhotosRow`): the sheet
 * closes on the press, so a toast says how it went ("Saved to Photos"). A
 * photo without a capture time of its own is dated from when the message
 * was sent (`savePhotos`' `sentAt`). Photos access refused for good offers
 * Settings; a no just now says nothing. A toast, not the hook's line under
 * the photo, because the sheet is gone by the time the save ends.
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

/** The messages whose photos are saving from a sheet now. */
const savingMessages = new Set<string>();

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
  const line = saveMessage(outcome);
  if (line) toast({ line });
}

/** What a toast says when a row's write is refused, then the reason. */
const MESSAGE_ACTION_FAILED = {
  save: "Couldn't save message",
  unsave: "Couldn't remove from Saved",
  pin: "Couldn't pin message",
  unpin: "Couldn't unpin message",
  flag: "Couldn't change the flag",
  removePreview: "Couldn't remove the preview",
} as const;

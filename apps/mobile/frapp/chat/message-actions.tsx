import { type ReactNode, useCallback, useMemo, useState } from "react";
import { withForwardedMasked, type BlockState } from "@repo/chat-core/blocks";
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
} from "@repo/chat-core/message-actions";
import { viewerImages, type ViewerImage } from "@repo/chat-core/attachments";
import { messageMenuRows, savePhotosLabel } from "@repo/chat-core/message-menu";
import { reactionPick } from "@repo/chat-core/reaction-spelling";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useBookmarkMessage,
  useBookmarkedMessageIds,
  useMessageAttachments,
  useUnbookmarkMessage,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import type { ForwardDestination } from "@repo/hooks/forward-destinations";
import {
  reminderSetDescription,
  useSetMessageReminder,
} from "@repo/hooks/use-message-reminders";
import {
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  messageLinkUrl,
} from "@repo/validation";
import { DELETE_MESSAGE_FAILED_TITLE } from "@/lib/chat/confirm-delete-message";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { CAMERA_ROLL_NAME, canSavePhotos, savePhotos } from "@/lib/save-photos";
import { offerPhotosSettings, saveMessage } from "@/lib/use-save-photos";
import { Button } from "../ui/button";
import { copyText as copyToClipboard } from "../ui/copy";
import { Dialog } from "../ui/dialog";
import { toast, toastLine } from "../ui/toast";
import { ForwardPicker } from "./forward-picker";
import {
  MessageSheet,
  messageSheetEntries,
  type MessageSheetHandlers,
} from "./message-sheet";
import { useReactionPicker } from "./reaction-picker";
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
  setPinned: (messageId: string, pinned: boolean) => Promise<void>;
  remove: (messageId: string) => Promise<void>;
  /** The read cursor's Mark unread (`useConversationReadCursor`). */
  markUnread: (messageId: string) => void;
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
    | ((target: ForwardTarget, destination: ForwardDestination) => void)
    | null;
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
 * today's long-press does, and says how it went in a toast. Close poll waits for
 * the poll card and its plus (4f, 4g). The thread screen has no sheet yet
 * (#7033), so a reply gets Remind me and Forward when it does, through this
 * hook.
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
  } = input;
  const [actingId, setActingId] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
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
      // Only Block reads it, and the sheet offers no Block yet.
      isMember: () => null,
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
    const rows = messageMenuRows({
      own: isOwnMessage(acting, viewerId),
      actions,
      canCopyText: !!copyText,
      // A build without the media library draws no Save (`canSavePhotos`).
      canSavePhotos:
        !acting.is_deleted && actingPhotos.length > 0 && canSavePhotos(),
      saved: saved.has(acting.id),
      canPin: canChangeMessagePin(acting, canManage, isAuditLog),
      pinned: !!acting.is_pinned,
      // The unread count never counts the viewer's own, an imported row or
      // a blocked member's, so moving the cursor there would change nothing.
      canMarkUnread: actions.canReport && acting.kind !== "imported",
      canCopyLink: !acting.thread_root_id,
      // Web's condition (`conversation.tsx`): where threads are offered.
      canThread: !!openThread && opensThread(acting),
      // Web's condition (`conversation.tsx`): a message that is still there.
      // A deleted one has no sheet today (`canOpenMessageActions`), so this
      // only holds the two apps to one rule if that ever changes.
      canRemind: !acting.is_deleted,
      canClosePoll: false,
      canForward: actions.canForward,
      // The phone's place for it: after Reply in thread (R6Phones).
      forwardIn: "main",
    });
    const id = acting.id;
    const failed = (title: string) => (error: unknown) =>
      toast({ line: toastLine(title, errorCopy(error)) });
    const copy = (text: string, done: string) =>
      copyToClipboard(text, done);
    const on: MessageSheetHandlers = {
      reply: startReply ? () => startReply(acting) : undefined,
      edit: startEdit ? () => startEdit(acting) : undefined,
      replyInThread: openThread ? () => openThread(acting) : undefined,
      copyText: copyText
        ? () => copy(copyText, MESSAGE_MENU_WORDS.copied)
        : undefined,
      savePhotos: () => void savePhotosOf(acting, actingPhotos),
      save: () =>
        void bookmark(id).catch(failed(MESSAGE_ACTION_FAILED.save)),
      unsave: () =>
        void unbookmark(id).catch(failed(MESSAGE_ACTION_FAILED.unsave)),
      pin: () => void setPinned(id, true).catch(failed(MESSAGE_ACTION_FAILED.pin)),
      unpin: () =>
        void setPinned(id, false).catch(failed(MESSAGE_ACTION_FAILED.unpin)),
      remindMe: () => setReminding({ id, step: "times" }),
      markUnread: () => markUnread(id),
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
    };
    return messageSheetEntries(rows, on, {
      savePhotos: savePhotosLabel(
        { app: "phone", place: CAMERA_ROLL_NAME },
        actingPhotos.length,
      ),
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
  ]);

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
    openActions: useCallback((message: ChatMessage) => setActingId(message.id), []),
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
  // `useSavePhotos` holds it: two runs would share one cache file.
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
} as const;

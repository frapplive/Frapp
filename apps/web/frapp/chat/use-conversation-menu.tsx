"use client";

import { useCallback, useState, type ReactNode } from "react";
import type { ViewerImage } from "@repo/chat-core/attachments";
import type { BlockState } from "@repo/chat-core/blocks";
import { editTargetFor } from "@repo/chat-core/composer-target";
import { forwardTargetOf, type ForwardTarget } from "@repo/chat-core/forward";
import type { MemberLookup } from "@repo/chat-core/message-actions";
import {
  closableCardKind,
  messageMenuInputFor,
} from "@repo/chat-core/message-menu";
import type { ChatMessage } from "@repo/chat-core/types";
import { useRemindMe } from "@repo/hooks";
import {
  canAddMessageToAgenda,
  type ChannelMeetingEvent,
} from "@repo/hooks/channel-meeting";
import type { ForwardDestination } from "@repo/hooks/forward-destinations";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import type { useChatChannel } from "@/lib/chat/use-chat-channel";
import { copyText as copyWords } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import { tellNoticeAs } from "../ui/toast";
import { useChapterModules } from "./chapter-modules";
import {
  CloseCardDialog,
  ClosePollDialog,
  closablePoll,
  type ClosingCard,
} from "./close-poll-dialog";
import { DeleteMessageDialog } from "./delete-dialog";
import { ForwardPicker } from "./forward-picker";
import type { useMessageExtras } from "./message-extras";
import { messageMenu } from "./message-menu";
import { RemindDialog } from "./remind-dialog";
import { ReportDialog } from "./report-dialog";

/** When a reminder will come, or why it couldn't be set. */
const sayReminder = tellNoticeAs("conversation: reminder");

/**
 * A conversation's message menu on web (the phone's is `useMessageActions`):
 * the rows a message offers (`messageMenuInputFor`, the rules both apps
 * share, #6997), and the questions some of them ask first, drawn by `node`.
 * A thread beside the conversation builds its own rows and asks the
 * conversation's Remind, Report and Forward.
 */
export function useConversationMenu(input: {
  channelId: string;
  viewerId: string | null;
  blockState: BlockState;
  isMember: MemberLookup;
  canPost: boolean;
  canReply: boolean;
  canManage: boolean;
  isAuditLog: boolean;
  /** The conversation takes answers to its cards (`channelTakesCardAnswers`). */
  takesAnswers: boolean;
  /** It offers threads (`channelAllowsThreads`). */
  threads: boolean;
  chat: Pick<
    ReturnType<typeof useChatChannel>,
    "delete" | "closePoll" | "closeCard" | "setPinned"
  >;
  extrasFor: ReturnType<typeof useMessageExtras>["extrasFor"];
  /** The channel's next meeting (#7689), whose agenda takes a message. */
  meeting: ChannelMeetingEvent | null;
  addToAgenda: (message: ChatMessage) => void;
  markUnread: (messageId: string) => void;
  openThread: (message: ChatMessage) => void;
  startReply: (message: ChatMessage) => void;
  startEdit: (target: ReturnType<typeof editTargetFor>) => void;
  /** Takes the message to the conversation picked for it. */
  forwardTo: (waiting: ForwardTarget, destination: ForwardDestination) => void;
}): {
  menuOf: (
    message: ChatMessage,
    photos?: readonly ViewerImage[],
    pressedFileId?: string | null,
  ) => MenuEntry[];
  remind: (messageId: string, at: Date) => void;
  /** Asks for a reminder's own day and time. */
  remindPick: (messageId: string) => void;
  report: (messageId: string) => void;
  /** Asks where to forward a message (#6524). */
  startForward: (message: ChatMessage) => void;
  node: ReactNode;
} {
  const {
    channelId,
    viewerId,
    blockState,
    isMember,
    canPost,
    canReply,
    canManage,
    isAuditLog,
    takesAnswers,
    threads,
    chat,
    extrasFor,
    meeting,
    addToAgenda,
    markUnread,
    openThread,
    startReply,
    startEdit,
  } = input;
  const { setPinned } = chat;
  const { pollsGate } = useChapterModules();
  const remind = useRemindMe(sayReminder);
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  // The message Forward was picked on, while its picker asks where.
  const [forwarding, setForwarding] = useState<ForwardTarget | null>(null);
  const [closingPoll, setClosingPoll] = useState<ChatMessage | null>(null);
  const [closingCard, setClosingCard] = useState<ClosingCard | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reminding, setReminding] = useState<string | null>(null);
  const startForward = useCallback(
    (message: ChatMessage) =>
      setForwarding(
        forwardTargetOf(message, true, blockState, viewerId) ?? null,
      ),
    [blockState, viewerId],
  );

  const menuOf = useCallback(
    (
      message: ChatMessage,
      photos?: readonly ViewerImage[],
      pressedFileId?: string | null,
    ) => {
      // The rules both apps share (#6997), Copy text's masking among them.
      const { actions, copyText, rows } = messageMenuInputFor(
        message,
        viewerId,
        {
          isMember,
          canReply,
          canPost,
          canManageChannel: canManage,
          inAuditLog: isAuditLog,
          blockState,
          threads,
          forwardIn: "rare",
        },
      );
      if (!actions.canOpen) return [];
      const more = extrasFor(message, actions);
      // A sign-up, form or Find a time its poster or a channel manager may
      // close early (#7590), where the conversation takes answers, as Close
      // poll is offered. Nothing in the audit log is closed.
      const closeCard =
        !isAuditLog && takesAnswers
          ? closableCardKind(message, viewerId, Date.now(), canManage)
          : null;
      // In a direct conversation too, Pin is offered as today (Paul,
      // 2026-12-03, #6450): its pinned list opens from its three dots.
      return messageMenu({
        ...more,
        ...rows,
        actions,
        copyText,
        // Download (#7567): the photos of a message that is still there.
        photos: message.is_deleted ? [] : photos,
        pressedFileId,
        sentAt: message.created_at,
        canClosePoll:
          !isAuditLog &&
          takesAnswers &&
          closablePoll(message, viewerId, {
            pollsGate,
            canManageChannels: canManage,
          }),
        closeCard,
        // The channel's next meeting takes any message that has words and
        // isn't on its agenda yet, until the meeting is over (#7689). Read
        // the clock lazily when the menu opens so 30s ticks never rebuild kit.
        canAddToAgenda: canAddMessageToAgenda(
          meeting,
          new Date(),
          message,
          copyText,
        ),
        on: {
          ...more.on,
          addToAgenda: () => addToAgenda(message),
          reply: () => startReply(message),
          thread: () => openThread(message),
          edit: () => startEdit(editTargetFor(message)),
          copyText: () =>
            copyWords(
              copyText ?? "",
              MESSAGE_MENU_WORDS.copied,
              "Copy message",
            ),
          togglePinned: () =>
            void setPinned(message.id, !message.is_pinned).catch(
              () => undefined,
            ),
          markUnread: () => markUnread(message.id),
          copyLink: () => copyLink(channelId, message.id),
          remind: (at) => remind(message.id, at),
          remindPick: () => setReminding(message.id),
          report: () => setReporting(message.id),
          delete: () => setDeleting(message),
          closePoll: () => setClosingPoll(message),
          closeCard: closeCard
            ? () => setClosingCard({ message, kind: closeCard })
            : undefined,
          forward: () => startForward(message),
        },
      });
    },
    [
      meeting,
      addToAgenda,
      extrasFor,
      startForward,
      pollsGate,
      remind,
      viewerId,
      isMember,
      canReply,
      canPost,
      canManage,
      isAuditLog,
      blockState,
      takesAnswers,
      setPinned,
      markUnread,
      channelId,
      threads,
      openThread,
      startReply,
      startEdit,
    ],
  );

  return {
    menuOf,
    remind,
    remindPick: setReminding,
    report: setReporting,
    startForward,
    node: (
      <>
        <DeleteMessageDialog
          message={deleting}
          onClose={() => setDeleting(null)}
          onDelete={(message) =>
            void chat.delete(message.id).catch(() => undefined)
          }
        />
        <ClosePollDialog
          message={closingPoll}
          onClose={() => setClosingPoll(null)}
          onConfirm={(message) =>
            void chat
              .closePoll(message.id, message.thread_root_id)
              .catch(() => undefined)
          }
        />
        <CloseCardDialog
          closing={closingCard}
          onClose={() => setClosingCard(null)}
          onConfirm={({ message, kind }) =>
            void chat
              .closeCard(message.id, message.thread_root_id, kind)
              .catch(() => undefined)
          }
        />
        <ReportDialog
          messageId={reporting}
          onClose={() => setReporting(null)}
        />
        <ForwardPicker
          open={forwarding !== null}
          viewerId={viewerId}
          onPick={(destination) => {
            const waiting = forwarding;
            setForwarding(null);
            if (waiting) input.forwardTo(waiting, destination);
          }}
          onClose={() => setForwarding(null)}
        />
        <RemindDialog
          open={reminding !== null}
          onClose={() => setReminding(null)}
          onPick={(at) => {
            if (reminding) remind(reminding, at);
            setReminding(null);
          }}
        />
      </>
    ),
  };
}

/** Copies a message's link: it opens the conversation at that message. */
export function copyLink(channelId: string, messageId: string) {
  copyWords(
    `${window.location.origin}${chatDeepLink({ channelId, messageId })}`,
    MESSAGE_MENU_WORDS.linkCopied,
    "Copy message link",
  );
}

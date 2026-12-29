"use client";

import { useCallback, useState, type ReactNode } from "react";
import type { ViewerImage } from "@repo/chat-core/attachments";
import type { BlockState } from "@repo/chat-core/blocks";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import { editTargetFor } from "@repo/chat-core/composer-target";
import type {
  MemberLookup,
  MessageActions,
} from "@repo/chat-core/message-actions";
import {
  closableCardKind,
  mayWriteAs,
  messageMenuInputFor,
} from "@repo/chat-core/message-menu";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  canAddMessageToAgenda,
  type ChannelMeetingEvent,
} from "@repo/hooks/channel-meeting";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import type { MenuEntry } from "@repo/ui/web/menu";
import { useChapterModules } from "./chapter-modules";
import {
  CloseCardDialog,
  ClosePollDialog,
  closablePoll,
  type ClosingCard,
} from "./close-poll-dialog";
import { DeleteMessageDialog } from "./delete-dialog";
import type { MessageExtras } from "./message-extras";
import { messageMenu } from "./message-menu";
import { copyText as copyWords } from "@repo/ui/web/copy";

/** The rows only a conversation's own list offers; a thread has none. */
export type ListRows = {
  /** It offers threads (`channelAllowsThreads`). */
  threads: boolean;
  startReply: (message: ChatMessage) => void;
  openThread: (message: ChatMessage) => void;
  markUnread: (messageId: string) => void;
  /** The channel's next meeting (#7689), whose agenda takes a message. */
  meeting: ChannelMeetingEvent | null;
  addToAgenda: (message: ChatMessage) => void;
};

const nothing = () => undefined;

/**
 * The menu on a message on web, in a conversation and in a thread beside it
 * (the phone's is `useMessageActions`): the rows it offers
 * (`messageMenuInputFor`, the rules both apps share, #6997), what each one
 * does, and the questions Delete, Close poll and Close card ask first, drawn
 * by `node`.
 */
export function useMessageMenu({
  channelId,
  threadRootId,
  viewerId,
  blockState,
  isMember,
  canPost,
  canReply,
  canManage,
  isAuditLog,
  between,
  takesAnswers,
  list,
  extrasFor,
  startEdit,
  setPinned,
  remind,
  remindPick,
  report,
  forward,
  remove,
  closePoll,
  closeCard,
}: {
  channelId: string;
  /** The first message of the thread this menu is in, or `null` outside one. */
  threadRootId: string | null;
  viewerId: string | null;
  blockState: BlockState;
  isMember: MemberLookup;
  /** The member may post in the channel. */
  canPost: boolean;
  /** They may reply here: to a message, or in the thread. */
  canReply: boolean;
  /** `channels:manage`, or `can_remove` between chapters. */
  canManage: boolean;
  isAuditLog: boolean;
  /** People from more than one chapter are in it. */
  between: boolean;
  /** Its cards take answers, so its poster or a manager may close one. */
  takesAnswers: boolean;
  /** `null` in a thread. */
  list: ListRows | null;
  extrasFor?: (message: ChatMessage, actions: MessageActions) => MessageExtras;
  startEdit: (target: ReturnType<typeof editTargetFor>) => void;
  setPinned: (messageId: string, pinned: boolean) => Promise<void>;
  remind: (messageId: string, at: Date) => void;
  /** Asks for a reminder's own day and time. */
  remindPick: (messageId: string) => void;
  report: (messageId: string) => void;
  /** Asks where to forward it (#6524). */
  forward: (message: ChatMessage) => void;
  /** The writes a question asks about first. */
  remove: (message: ChatMessage) => void;
  closePoll: (message: ChatMessage) => void;
  closeCard: (message: ChatMessage, kind: ClosableCardKind) => void;
}): {
  menuOf: (
    message: ChatMessage,
    photos?: readonly ViewerImage[],
    pressedFileId?: string | null,
  ) => MenuEntry[];
  node: ReactNode;
} {
  const { pollsGate } = useChapterModules();
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  const [closingPoll, setClosingPoll] = useState<ChatMessage | null>(null);
  const [closingCard, setClosingCard] = useState<ClosingCard | null>(null);

  const menuOf = useCallback(
    (
      message: ChatMessage,
      photos?: readonly ViewerImage[],
      pressedFileId?: string | null,
    ) => {
      const inThread = threadRootId !== null;
      // A thread's first message is a message of the channel's own list; its
      // replies aren't in it.
      const inList = !inThread || message.id === threadRootId;
      const { actions, copyText, rows } = messageMenuInputFor(
        message,
        viewerId,
        {
          isMember,
          canReply: !inThread && canReply,
          canPost: mayWriteAs(message.id, threadRootId, { canPost, canReply }),
          canManageChannel: canManage,
          inAuditLog: isAuditLog,
          blockState,
          threads: list?.threads ?? false,
          forwardIn: "rare",
          between,
        },
      );
      if (!actions.canOpen) return [];
      const more = extrasFor?.(message, actions);
      // A poll, sign-up, form or Find a time its poster or a channel manager
      // may close early (#6804, #7590), where the conversation takes answers.
      // Nothing in the audit log is closed (#5388).
      const closes = takesAnswers && !isAuditLog;
      const closeable = closes
        ? closableCardKind(message, viewerId, Date.now(), canManage)
        : null;
      // In a direct conversation too, Pin is offered as today (Paul,
      // 2026-12-03, #6450): its pinned list opens from its three dots.
      return messageMenu({
        ...more,
        ...rows,
        actions,
        copyText,
        // Mention writes in the conversation's draft, not a thread's.
        canMention: !inThread && more?.canMention,
        canPin: inList && rows.canPin,
        canMarkUnread: !inThread && rows.canMarkUnread,
        // Download (#7567): the photos of a message that is still there.
        photos: message.is_deleted ? [] : photos,
        pressedFileId,
        sentAt: message.created_at,
        canClosePoll:
          closes &&
          closablePoll(message, viewerId, {
            pollsGate,
            canManageChannels: canManage,
          }),
        closeCard: closeable,
        // The channel's next meeting takes any message that has words and
        // isn't on its agenda yet, until the meeting is over (#7689). Read
        // the clock lazily when the menu opens so 30s ticks never rebuild kit.
        canAddToAgenda: canAddMessageToAgenda(
          list?.meeting ?? null,
          new Date(),
          message,
          copyText,
        ),
        on: {
          ...more?.on,
          addToAgenda: () => list?.addToAgenda(message),
          reply: () => list?.startReply(message),
          thread: () => list?.openThread(message),
          markUnread: () => list?.markUnread(message.id),
          edit: () => startEdit(editTargetFor(message)),
          copyText: () =>
            copyWords(
              copyText ?? "",
              MESSAGE_MENU_WORDS.copied,
              "Copy message",
            ),
          togglePinned: () =>
            void setPinned(message.id, !message.is_pinned).catch(nothing),
          copyLink: () => copyLink(channelId, message.id),
          remind: (at) => remind(message.id, at),
          remindPick: () => remindPick(message.id),
          report: () => report(message.id),
          delete: () => setDeleting(message),
          closePoll: () => setClosingPoll(message),
          closeCard: closeable
            ? () => setClosingCard({ message, kind: closeable })
            : undefined,
          forward: () => forward(message),
        },
      });
    },
    [
      channelId,
      threadRootId,
      viewerId,
      blockState,
      isMember,
      canPost,
      canReply,
      canManage,
      isAuditLog,
      between,
      takesAnswers,
      list,
      extrasFor,
      pollsGate,
      startEdit,
      setPinned,
      remind,
      remindPick,
      report,
      forward,
    ],
  );

  return {
    menuOf,
    node: (
      <>
        <DeleteMessageDialog
          message={deleting}
          onClose={() => setDeleting(null)}
          onDelete={remove}
        />
        <ClosePollDialog
          message={closingPoll}
          onClose={() => setClosingPoll(null)}
          onConfirm={closePoll}
        />
        <CloseCardDialog
          closing={closingCard}
          onClose={() => setClosingCard(null)}
          onConfirm={({ message, kind }) => closeCard(message, kind)}
        />
      </>
    ),
  };
}

/** Copies a message's link: it opens the conversation at that message. */
function copyLink(channelId: string, messageId: string) {
  copyWords(
    `${window.location.origin}${chatDeepLink({ channelId, messageId })}`,
    MESSAGE_MENU_WORDS.linkCopied,
    "Copy message link",
  );
}

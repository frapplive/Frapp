"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { ViewerImage } from "@repo/chat-core/attachments";
import type { BlockState } from "@repo/chat-core/blocks";
import type { editTargetFor } from "@repo/chat-core/composer-target";
import { forwardTargetOf, type ForwardTarget } from "@repo/chat-core/forward";
import type { MemberLookup } from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { useRemindMe } from "@repo/hooks";
import type { ChannelMeetingEvent } from "@repo/hooks/channel-meeting";
import type { ForwardDestination } from "@repo/hooks/forward-destinations";
import type { useChatChannel } from "@/lib/chat/use-chat-channel";
import type { MenuEntry } from "@repo/ui/web/menu";
import { tellNoticeAs } from "@repo/ui/web/toast";
import { ForwardPicker } from "./forward-picker";
import type { useMessageExtras } from "./message-extras";
import { REMIND_TIMES } from "@repo/hooks/when-times";
import { WhenDialog } from "./when-dialog";
import { ReportDialog } from "./report-dialog";
import { useMessageMenu, type ListRows } from "./use-message-menu";

const nothing = () => undefined;

/** When a reminder will come, or why it couldn't be set. */
const sayReminder = tellNoticeAs("conversation: reminder");

/**
 * A conversation's message menu on web (`useMessageMenu`), and the questions
 * Remind, Report and Forward ask, drawn by `node` with the menu's own. A
 * thread beside the conversation has its own menu and asks these three here.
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
  /** People from more than one chapter are in it. */
  between: boolean;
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
    between,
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
  const remind = useRemindMe(sayReminder);
  // The message Forward was picked on, while its picker asks where.
  const [forwarding, setForwarding] = useState<ForwardTarget | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reminding, setReminding] = useState<string | null>(null);
  const startForward = useCallback(
    (message: ChatMessage) =>
      setForwarding(
        forwardTargetOf(message, true, blockState, viewerId) ?? null,
      ),
    [blockState, viewerId],
  );
  const list = useMemo<ListRows>(
    () => ({
      threads,
      startReply,
      openThread,
      markUnread,
      meeting,
      addToAgenda,
    }),
    [threads, startReply, openThread, markUnread, meeting, addToAgenda],
  );
  const { menuOf, node } = useMessageMenu({
    channelId,
    threadRootId: null,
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
    setPinned: chat.setPinned,
    remind,
    remindPick: setReminding,
    report: setReporting,
    forward: startForward,
    remove: (message) => void chat.delete(message.id).catch(nothing),
    closePoll: (message) =>
      void chat.closePoll(message.id, message.thread_root_id).catch(nothing),
    closeCard: (message, kind) =>
      void chat
        .closeCard(message.id, message.thread_root_id, kind)
        .catch(nothing),
  });

  return {
    menuOf,
    remind,
    remindPick: setReminding,
    report: setReporting,
    startForward,
    node: (
      <>
        {node}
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
        <WhenDialog
          open={reminding !== null}
          times={REMIND_TIMES}
          onClose={() => setReminding(null)}
          onPick={(at) => {
            if (reminding) remind(reminding, at);
          }}
        />
      </>
    ),
  };
}

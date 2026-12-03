"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { AUDIT_LOG_COMPOSER_NOTE } from "@repo/chat-core/audit-log-copy";
import {
  conversationReadStatus,
  type ChannelLatestMessage,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import { decorateThread } from "@repo/chat-core/grouping";
import {
  canChangeMessagePin,
  channelAllowsReplies,
  copyableText,
  DELETE_MESSAGE_CONFIRM_BODY,
  DELETE_MESSAGE_CONFIRM_TITLE,
  messageActionsFor,
  rosterMembership,
} from "@repo/chat-core/message-actions";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import { typingLabel } from "@repo/chat-core/typing-label";
import { reactionActionType, type ChatMessage } from "@repo/chat-core/types";
import {
  claimViewedChannel,
  directChannelDisplayName,
  holdChannelUnread,
  isChannelHeldUnread,
  newMessagesMark,
  readArrival,
  releaseChannelUnread,
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useBookmarkedMessageIds,
  useBookmarkMessage,
  useChannelLatestMessages,
  useChannelMembers,
  useChannelUnreadCounts,
  useMarkChannelRead,
  useMarkMessageUnread,
  useMemberDisplayNames,
  useMyPermissions,
  useUnbookmarkMessage,
  type NewMessagesMark,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import {
  backLabel,
  can,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
} from "@repo/validation";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { Composer, ComposerClosed, type ComposerTarget } from "./composer";
import { messageMenu } from "./message-menu";
import type { RowKit } from "./message-row";
import { ReportDialog } from "./report-dialog";
import { Timeline } from "./timeline";

/**
 * One conversation (R6Chat, R6DMs): its header, its messages and the
 * composer. A channel reads "# Brothers" and how many are in it; a direct
 * conversation shows the person's face, and whether they're online.
 *
 * Everything under it is today's chat, opened to the new tree by name
 * (`spec/ui/cutover.md` § The fence): the one realtime manager and its
 * channel topic (`useChatChannel`), the outbox that sends what was written
 * offline, the block list, and the read cursor. This draws them; it changes
 * none of them.
 */
export function Conversation({
  channel,
  back,
}: {
  channel: ChatChannel;
  /**
   * Where a back arrow before the title goes, when the conversation has the
   * middle to itself (a narrow window, R15Shell).
   */
  back?: { to: string; onBack: () => void };
}) {
  const channelId = channel.id;
  const viewerId = useChatViewerId();
  const names = useMemberDisplayNames();
  const presence = useChapterPresenceContext();
  const chat = useChatChannel(channelId);
  const direct = channel.type === "DM" || channel.type === "GROUP_DM";
  const title = direct
    ? conversationTitle(channel, viewerId, names.byId)
    : channel.name;
  const members = useChannelMembers(channelId, {
    enabled: !direct || channel.type === "GROUP_DM",
  });
  const other =
    channel.type === "DM"
      ? ((channel.member_ids ?? []).find((id) => id !== viewerId) ?? null)
      : null;

  // Under your last message in a one-to-one conversation, whether it was
  // read: the same server word the Messages list shows.
  const receipt = useReceipt(channel, viewerId);

  // The connection mark in the sidebar says how this conversation's link is.
  useReportOpenChatTransport(chat.connection);

  const { markRead, markUnread } = useReadCursor(channelId);
  const mark = useOpenMark(channelId);

  // What the member may do here.
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const canManage = can("channels:manage", permissions);
  const isAuditLog = channel.is_audit_log === true;
  const canPost = isAuditLog
    ? false
    : (channel.can_post ?? !channel.is_read_only);
  const canReply = channelAllowsReplies({
    can_post: canPost,
    is_read_only: channel.is_read_only,
  });
  const isMember = useMemo(
    () =>
      rosterMembership({
        byId: names.byId,
        isPending: names.isPending,
        isError: names.isError,
      }),
    [names.byId, names.isPending, names.isError],
  );

  const { thread } = useThreadBlockList(chat.messages, viewerId);
  const rows = useMemo(() => decorateThread(thread.rows), [thread.rows]);
  const byId = useMemo(
    () => new Map(chat.messages.map((message) => [message.id, message])),
    [chat.messages],
  );

  const saved = useBookmarkedMessageIds();
  const save = useBookmarkMessage();
  const unsave = useUnbookmarkMessage();

  const [target, setTarget] = useState<ComposerTarget | null>(null);
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const jump = useRef<((messageId: string) => void) | null>(null);

  const authorName = useCallback(
    (message: Pick<ChatMessage, "sender_id" | "author_name">) =>
      resolveAuthorLabel(message, names.nameFor, null),
    [names.nameFor],
  );

  const startReply = useCallback(
    (message: ChatMessage) =>
      setTarget({
        kind: "reply",
        messageId: message.id,
        name: authorName(message),
        text: replyPreviewText(message),
      }),
    [authorName, setTarget],
  );

  const menuOf = useCallback(
    (message: ChatMessage) => {
      const actions = messageActionsFor(message, viewerId, {
        isMember,
        canReply,
        canPost,
        canManageChannel: canManage,
        inAuditLog: isAuditLog,
      });
      if (!actions.canOpen) return [];
      const own = !!viewerId && message.sender_id === viewerId;
      const copyText = copyableText(message);
      return messageMenu({
        own,
        actions,
        copyText,
        saved: saved.has(message.id),
        canPin: canChangeMessagePin(message, canManage, isAuditLog),
        pinned: message.is_pinned,
        canMarkUnread: actions.canReport && message.kind !== "imported",
        canCopyLink: !message.thread_root_id,
        on: {
          reply: () => startReply(message),
          edit: () =>
            setTarget({
              kind: "edit",
              messageId: message.id,
              text: message.content,
            }),
          copyText: () => copy(copyText ?? "", MESSAGE_MENU_WORDS.copied),
          toggleSaved: () =>
            (saved.has(message.id) ? unsave : save).mutate(message.id, {
              onError: (error) => toast({ line: errorCopy(error) }),
            }),
          togglePinned: () =>
            void chat
              .setPinned(message.id, !message.is_pinned)
              .catch(() => undefined),
          markUnread: () => markUnread(message.id),
          copyLink: () =>
            copy(
              `${window.location.origin}${chatDeepLink({ channelId, messageId: message.id })}`,
              MESSAGE_MENU_WORDS.linkCopied,
            ),
          report: () => setReporting(message.id),
          delete: () => setDeleting(message),
        },
      });
    },
    [
      viewerId,
      isMember,
      canReply,
      canPost,
      canManage,
      isAuditLog,
      saved,
      save,
      unsave,
      chat,
      markUnread,
      channelId,
      startReply,
      setTarget,
      setDeleting,
      setReporting,
    ],
  );

  const kit = useMemo<RowKit>(
    () => ({
      viewerId,
      authorOf: (message) => ({
        name: authorName(message),
        src: resolveAuthorAvatar(message, names.avatarFor, undefined),
        tint: message.sender_id ? names.avatarTintFor(message.sender_id) : null,
      }),
      nameOf: (userId) =>
        resolveAuthorLabel({ sender_id: userId }, names.nameFor, null),
      quoteOf: (message) => {
        const original = message.reply_to_id
          ? byId.get(message.reply_to_id)
          : undefined;
        return original
          ? { name: authorName(original), text: replyPreviewText(original) }
          : null;
      },
      menuOf,
      canReply,
      startReply,
      canReact: canReply,
      toggleReaction: (message, emoji) => {
        const reactors = message.reactions[reactionActionType(emoji)] ?? [];
        const mine = !!viewerId && reactors.includes(viewerId);
        void (mine
          ? chat.unreact(message.id, emoji)
          : chat.react(message.id, emoji));
      },
      retry: (message) => void chat.retry(message.client_message_id),
      discard: (message) => void chat.discard(message.client_message_id),
      jumpTo: (messageId) => jump.current?.(messageId),
      receiptOf: (message) =>
        message.id === receipt?.messageId ? receipt.status : null,
    }),
    [
      viewerId,
      authorName,
      names,
      byId,
      menuOf,
      canReply,
      startReply,
      chat,
      receipt,
    ],
  );

  const typing = typingLabel(chat.typingUsers, (id) => names.nameFor(id));
  const memberCount = members.data ? (members.data as unknown[]).length : null;
  const otherLine = other ? presence.lineOf(other) : null;

  return (
    <Pane aria-label={title}>
      <PaneHeader
        title={direct ? title : `# ${title}`}
        lead={
          back || other ? (
            <>
              {back ? (
                <IconButton
                  label={backLabel(back.to)}
                  onClick={back.onBack}
                  className="fr:-ml-2.5"
                >
                  <ChevronLeft aria-hidden="true" />
                </IconButton>
              ) : null}
              {other ? (
                <Face
                  name={title}
                  src={names.avatarFor(other)}
                  tint={names.avatarTintFor(other)}
                  size="medium"
                  away={presence.statusOf(other) !== "online"}
                />
              ) : null}
            </>
          ) : undefined
        }
        meta={
          other
            ? (otherLine ?? undefined)
            : memberCount !== null
              ? CHANNEL_VIEW_WORDS.memberCount(memberCount)
              : undefined
        }
      />
      {chat.loadError && chat.messages.length === 0 ? (
        <div className="fr:flex fr:flex-1 fr:items-center fr:justify-center fr:px-pane-pad">
          <ErrorCard
            title={CHANNEL_VIEW_WORDS.failed}
            error={chat.loadError}
            onRetry={() => void chat.loadNewer()}
          />
        </div>
      ) : chat.isLoading && chat.messages.length === 0 ? (
        <Skeleton
          label={CHANNEL_VIEW_WORDS.loading}
          className="fr:flex-1 fr:justify-end fr:px-pane-pad fr:pb-4"
        >
          <SkeletonRow lead="person" />
          <SkeletonRow lead="person" width="long" />
          <SkeletonRow lead="person" width="short" />
        </Skeleton>
      ) : rows.length === 0 && thread.heldCount === 0 ? (
        <div className="fr:flex fr:flex-1 fr:items-end fr:px-pane-pad fr:pb-4">
          <EmptyLine>{CHANNEL_VIEW_WORDS.empty}</EmptyLine>
        </div>
      ) : (
        <Timeline
          channelId={channelId}
          name={title}
          rows={rows}
          heldCount={thread.heldCount}
          kit={kit}
          mark={mark}
          onMarkRead={markRead}
          hasOlder={chat.hasOlder}
          isLoadingOlder={chat.isLoadingOlder}
          olderError={Boolean(chat.olderError)}
          loadOlder={() => void chat.loadOlder()}
          jumpRef={jump}
          footer={
            <p
              aria-live="polite"
              className="fr:m-0 fr:h-5 fr:truncate fr:pl-14 fr:text-small fr:text-text-faint"
            >
              {typing ?? ""}
            </p>
          }
        />
      )}
      {canPost ? (
        <Composer
          placeholder={
            direct
              ? COMPOSER_WORDS.personPlaceholder(title)
              : COMPOSER_WORDS.channelPlaceholder(title)
          }
          draft={chat.draft}
          onDraftChange={chat.setDraft}
          target={target}
          onCancelTarget={() => setTarget(null)}
          onTyping={chat.emitTyping}
          onSend={(text) => {
            const replyToId =
              target?.kind === "reply" ? target.messageId : undefined;
            setTarget(null);
            void chat
              .send(text, { replyToId })
              .catch((error: unknown) => toast({ line: errorCopy(error) }));
          }}
          onSaveEdit={(messageId, text) => chat.edit(messageId, text)}
        />
      ) : (
        <ComposerClosed
          line={
            isAuditLog
              ? AUDIT_LOG_COMPOSER_NOTE
              : COMPOSER_WORDS.readOnly(title)
          }
        />
      )}
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title={DELETE_MESSAGE_CONFIRM_TITLE}
        line={DELETE_MESSAGE_CONFIRM_BODY}
        actions={
          <>
            <Button variant="quiet" onClick={() => setDeleting(null)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const message = deleting;
                setDeleting(null);
                if (message)
                  void chat.delete(message.id).catch(() => undefined);
              }}
            >
              {MESSAGE_MENU_WORDS.delete}
            </Button>
          </>
        }
      />
      <ReportDialog messageId={reporting} onClose={() => setReporting(null)} />
    </Pane>
  );
}

/**
 * A direct conversation's name: the other person, or the people in a
 * group (`directChannelDisplayName`, as both apps name it).
 */
export function conversationTitle(
  channel: ChatChannel,
  viewerId: string | null,
  byId: Parameters<typeof directChannelDisplayName>[2],
): string {
  return directChannelDisplayName(
    {
      name: channel.name,
      type: channel.type,
      member_ids: channel.member_ids ?? [],
    },
    viewerId,
    byId,
  );
}

/** Copies words to the clipboard and says so, or says it couldn't. */
function copy(text: string, done: string) {
  void (async () => {
    try {
      // Inside the try: without a secure context `navigator.clipboard` is
      // undefined, and the call throws before any promise exists.
      await navigator.clipboard.writeText(text);
      toast({ line: done });
    } catch {
      toast({ line: MESSAGE_MENU_WORDS.copyFailed });
    }
  })();
}

/**
 * The read cursor, as today's chat moves it (`spec/behavior/chat/README.md`
 * § Read Receipts): opening a conversation stamps it read, a message landing
 * in it while it is on screen is stamped by the app-wide realtime binding
 * (`claimViewedChannel`), and leaving stamps it again. Mark unread from here
 * holds the channel so nothing stamps it until it is opened again, as the
 * phone does.
 */
function useReadCursor(channelId: string) {
  const markReadMutation = useMarkChannelRead();
  const stamp = markReadMutation.mutate;
  const unread = useMarkMessageUnread();
  const release = useRef<(() => void) | null>(null);
  useEffect(() => {
    releaseChannelUnread(channelId);
    stamp(channelId);
    const releaseViewed = claimViewedChannel(channelId);
    release.current = releaseViewed;
    return () => {
      releaseViewed();
      release.current = null;
      if (!isChannelHeldUnread(channelId)) stamp(channelId);
    };
  }, [channelId, stamp]);
  const markRead = useCallback(() => {
    releaseChannelUnread(channelId);
    stamp(channelId);
  }, [channelId, stamp]);
  const unreadAsync = unread.mutateAsync;
  const markUnread = useCallback(
    (messageId: string) => {
      holdChannelUnread(channelId);
      release.current?.();
      release.current = null;
      unreadAsync(messageId).catch((error: unknown) =>
        toast({ line: errorCopy(error) }),
      );
    },
    [channelId, unreadAsync],
  );
  return { markRead, markUnread };
}

/** Your last message in a one-to-one conversation, and whether it was read. */
function useReceipt(
  channel: ChatChannel,
  viewerId: string | null,
): { messageId: string; status: ConversationReadStatus } | null {
  const latest = useChannelLatestMessages();
  const row =
    channel.type === "DM" && Array.isArray(latest.data)
      ? (latest.data as ChannelLatestMessage[]).find(
          (entry) => entry.channel_id === channel.id,
        )
      : undefined;
  const status = conversationReadStatus(row, viewerId);
  const messageId = status ? (row?.message_id ?? null) : null;
  // Kept while it says the same, so the rows' kit doesn't change with it.
  return useMemo(
    () => (messageId && status ? { messageId, status } : null),
    [messageId, status],
  );
}

/**
 * What the unread count said as the conversation opened: where the "New"
 * line goes. Taken once per visit, so the open's own stamp moves nothing.
 */
function useOpenMark(channelId: string): NewMessagesMark | null {
  const counts = useChannelUnreadCounts();
  const [taken, setTaken] = useState<{
    channelId: string;
    mark: NewMessagesMark | null;
  } | null>(null);
  if (counts.data !== undefined && taken?.channelId !== channelId) {
    setTaken({
      channelId,
      mark: newMessagesMark(
        readArrival(counts.data, channelId) ?? { unread: 0, lastReadAt: null },
      ),
    });
  }
  return taken?.channelId === channelId ? taken.mark : null;
}

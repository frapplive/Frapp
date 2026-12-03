"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ChevronLeft, Users } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { AUDIT_LOG_COMPOSER_NOTE } from "@repo/chat-core/audit-log-copy";
import { decorateThread } from "@repo/chat-core/grouping";
import {
  canChangeMessagePin,
  channelAllowsReplies,
  channelAllowsThreadReplies,
  channelAllowsThreads,
  copyableText,
  messageActionsFor,
  rosterMembership,
} from "@repo/chat-core/message-actions";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import { typingLabel } from "@repo/chat-core/typing-label";
import {
  chatMessagesKey,
  reactionActionType,
  type ChatMessage,
} from "@repo/chat-core/types";
import { loadedReachesCursor } from "@repo/chat-core/deleted";
import { useQueryClient } from "@tanstack/react-query";
import {
  directChannelDisplayName,
  otherMemberId,
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useBookmarkedMessageIds,
  useBookmarkMessage,
  useChannelMembers,
  useMemberDisplayNames,
  useMyPermissions,
  useUnbookmarkMessage,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useReportOpenChatTransport } from "@repo/hooks/open-chat-transport";
import {
  backLabel,
  can,
  isDirectChannel,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  MESSAGE_MENU_WORDS,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { closeAddress, pushAddress } from "@/lib/address/address";
import { CHAT_THREAD_PARAM, chatDeepLink } from "@/lib/chat/chat-links";
import { useChatChannel } from "@/lib/chat/use-chat-channel";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { useWindowForm } from "../shell/use-window-form";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { Composer, ComposerClosed, type ComposerTarget } from "./composer";
import { DeleteMessageDialog } from "./delete-dialog";
import { MembersPane } from "./members-pane";
import { messageMenu } from "./message-menu";
import { opensThread, type RowKit } from "./message-row";
import { ReportDialog } from "./report-dialog";
import { useOpenMark, useReadCursor, useReceipt } from "./read-cursor";
import { sidePaneFor, useMembersShown } from "./side-pane";
import { ThreadPane, type ThreadTools } from "./thread-pane";
import { Timeline } from "./timeline";

/**
 * One conversation (R6Chat, R6DMs): its header, its messages and the
 * composer. A channel reads "# Brothers" and how many are in it; a direct
 * conversation shows the person's face, and whether they're online.
 *
 * Beside it, one pane at a time (R6Chat, R6Thread): who is in it, or a
 * thread the address names. In a narrow window that pane takes the
 * conversation's place, with a back arrow to it (R15Shell).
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
  const direct = isDirectChannel(channel);
  const title = direct
    ? conversationTitle(channel, viewerId, names.byId)
    : channel.name;
  const members = useChannelMembers(channelId, {
    enabled: !direct || channel.type === "GROUP_DM",
  });
  const other = channel.type === "DM" ? otherMemberId(channel, viewerId) : null;
  // The hook's own callbacks are stable; the object around them is not, so
  // the rows' kit depends on these and not on it.
  const { nameFor, avatarFor, avatarTintFor } = names;
  const { react, unreact, retry, discard, setPinned } = chat;
  const queryClient = useQueryClient();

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
  const threads = channelAllowsThreads(channel);
  const canReplyInThread =
    !isAuditLog &&
    channelAllowsThreadReplies({
      can_post: channel.can_post,
      is_read_only: channel.is_read_only,
    });

  // The pane beside: a thread the address names, else Members where the
  // member left it open. A channel opens with its members (R6Chat); a group
  // conversation, and any conversation in a narrow window, only when asked.
  const params = useSearchParams();
  const narrow = useWindowForm() !== "wide";
  const hasMembers = channel.type !== "DM";
  const [membersShown, setMembersShown] = useMembersShown();
  const [membersHere, setMembersHere] = useState(false);
  const remembers = !narrow && !direct;
  const side = sidePaneFor({
    threadId: params.get(CHAT_THREAD_PARAM),
    threads,
    hasMembers,
    membersShown: remembers ? membersShown : membersHere,
  });
  const membersOpen = side?.kind === "members";
  const setMembers = (shown: boolean) =>
    remembers ? setMembersShown(shown) : setMembersHere(shown);
  // Opening is a step in history; closing goes Back over it when this tab
  // pushed it, as today's chat does, so Back never lands on the same page.
  const openThread = useCallback(
    (message: ChatMessage) => pushAddress({ [CHAT_THREAD_PARAM]: message.id }),
    [],
  );
  const closeThread = () => closeAddress([CHAT_THREAD_PARAM]);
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
  const save = useBookmarkMessage().mutate;
  const unsave = useUnbookmarkMessage().mutate;
  const toggleSaved = useCallback(
    (messageId: string) =>
      (saved.has(messageId) ? unsave : save)(messageId, {
        onError: (error) => toast({ line: errorCopy(error) }),
      }),
    [saved, save, unsave],
  );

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
        canThread: threads && opensThread(message),
        on: {
          reply: () => startReply(message),
          thread: () => openThread(message),
          edit: () =>
            setTarget({
              kind: "edit",
              messageId: message.id,
              text: message.content,
            }),
          copyText: () => copy(copyText ?? "", MESSAGE_MENU_WORDS.copied),
          toggleSaved: () => toggleSaved(message.id),
          togglePinned: () =>
            void setPinned(message.id, !message.is_pinned).catch(
              () => undefined,
            ),
          markUnread: () => markUnread(message.id),
          copyLink: () => copyLink(channelId, message.id),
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
      toggleSaved,
      setPinned,
      markUnread,
      channelId,
      threads,
      openThread,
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
        src: resolveAuthorAvatar(message, avatarFor, undefined),
        tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
      }),
      nameOf: (userId) =>
        resolveAuthorLabel({ sender_id: userId }, nameFor, null),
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
        void (mine ? unreact(message.id, emoji) : react(message.id, emoji));
      },
      retry: (message) => void retry(message.client_message_id),
      discard: (message) => void discard(message.client_message_id),
      openThread: threads ? openThread : null,
      jumpTo: (messageId) => jump.current?.(messageId),
      receiptOf: (message) =>
        message.id === receipt?.messageId ? receipt.status : null,
    }),
    [
      viewerId,
      authorName,
      avatarFor,
      avatarTintFor,
      nameFor,
      byId,
      menuOf,
      canReply,
      startReply,
      react,
      unreact,
      retry,
      discard,
      threads,
      openThread,
      receipt,
    ],
  );

  // What a thread beside the conversation shares with it: the people, the
  // member's rules here, and the channel's own row writes.
  const { edit: editRow, delete: deleteRow } = chat;
  const threadTools = useMemo<ThreadTools>(
    () => ({
      viewerId,
      authorOf: kit.authorOf,
      nameOf: kit.nameOf,
      isMember,
      canManage,
      canReply: canReplyInThread,
      canPost,
      isAuditLog,
      saved,
      toggleSaved,
      react,
      unreact,
      edit: (id, text, root) => editRow(id, text, root),
      remove: (id, root) => deleteRow(id, root),
      setPinned: (id, pinned) => setPinned(id, pinned),
      copy,
      copyLink: (messageId) => copyLink(channelId, messageId),
      report: setReporting,
    }),
    [
      viewerId,
      kit.authorOf,
      kit.nameOf,
      isMember,
      canManage,
      canReplyInThread,
      canPost,
      isAuditLog,
      saved,
      toggleSaved,
      react,
      unreact,
      editRow,
      deleteRow,
      setPinned,
      channelId,
    ],
  );

  const typing = typingLabel(chat.typingUsers, (id) => names.nameFor(id));
  const memberCount = members.data ? (members.data as unknown[]).length : null;
  const otherLine = other ? presence.lineOf(other) : null;

  // In a narrow window the pane beside takes the conversation's place, and
  // its back arrow returns to it.
  const heading = direct ? title : `# ${title}`;
  const backToConversation = narrow
    ? {
        to: heading,
        onBack: () =>
          side?.kind === "thread" ? closeThread() : setMembers(false),
      }
    : undefined;
  const sidePane =
    side?.kind === "thread" ? (
      <ThreadPane
        key={side.rootId}
        channelId={channelId}
        name={title}
        direct={direct}
        rootId={side.rootId}
        heldRoot={byId.get(side.rootId) ?? null}
        tools={threadTools}
        onClose={closeThread}
        back={backToConversation}
      />
    ) : side?.kind === "members" ? (
      <MembersPane
        channelId={channelId}
        onClose={() => setMembers(false)}
        back={backToConversation}
      />
    ) : null;

  const dialogs = (
    <>
      <DeleteMessageDialog
        message={deleting}
        onClose={() => setDeleting(null)}
        onDelete={(message) =>
          void chat.delete(message.id).catch(() => undefined)
        }
      />
      <ReportDialog messageId={reporting} onClose={() => setReporting(null)} />
    </>
  );

  // Narrow, the pane beside takes the middle and the conversation waits
  // hidden under it, so going back finds the timeline where it was.
  const covered = narrow && sidePane !== null;

  return (
    <>
      <Pane aria-label={title} hidden={covered}>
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
          panes={
            hasMembers ? (
              <IconButton
                label={SIDE_PANE_WORDS.members}
                aria-pressed={side?.kind === "members"}
                onClick={() => {
                  if (side?.kind === "thread") {
                    closeThread();
                    setMembers(true);
                  } else setMembers(!membersOpen);
                }}
              >
                <Users aria-hidden="true" />
              </IconButton>
            ) : undefined
          }
        />
        {chat.loadError && chat.messages.length === 0 ? (
          <div className="fr:flex fr:flex-1 fr:items-center fr:justify-center fr:px-pane-pad">
            <ErrorCard
              title={CHANNEL_VIEW_WORDS.failed}
              error={chat.loadError}
              onRetry={() =>
                void queryClient.refetchQueries({
                  queryKey: chatMessagesKey(channelId),
                })
              }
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
            // A window whose read messages were all deleted since still holds
            // the cursor: never page history for it (today's guard).
            hasOlder={
              chat.hasOlder && !loadedReachesCursor(chat.messages, mark)
            }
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
      </Pane>
      {sidePane}
      {dialogs}
    </>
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

/** Copies a message's link: it opens the conversation at that message. */
function copyLink(channelId: string, messageId: string) {
  copy(
    `${window.location.origin}${chatDeepLink({ channelId, messageId })}`,
    MESSAGE_MENU_WORDS.linkCopied,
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

"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  channelPreviewLine,
  conversationReadStatus,
  NO_MESSAGES_PREVIEW,
  type ChannelLatestMessage,
} from "@repo/chat-core/channel-preview";
import {
  compareLatestFirst,
  landingChannelId,
  lastChannelLandingId,
  otherMemberId,
  resolveAuthorLabel,
  resolveAuthorName,
  sidebarUnreadCounts,
  useActiveChapterId,
  useChannelLatestMessages,
  useChannels,
  useChannelUnreadCounts,
  useMemberDisplayNames,
  useSidebarPreferences,
} from "@repo/hooks";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import {
  CHANNEL_VIEW_WORDS,
  isDirectChannel,
  MESSAGES_PAGE_WORDS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import {
  CHAT_MESSAGE_PARAM,
  CHAT_THREAD_PARAM,
  type ChatView,
} from "@/lib/chat/chat-links";
import { readLastChannel, writeLastChannel } from "@/lib/chat/last-channel";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { CHANNEL_LIST_WORDS } from "../shell/channel-list";
import {
  CHANNEL_PARAM,
  chatAddress,
  CONVERSATION_PATHS,
  useOpenChannel,
} from "../shell/open-channel";
import { UnreadDot } from "../shell/count";
import { useWindowForm } from "../shell/use-window-form";
import { cn } from "../ui/cn";
import { SearchField } from "../ui/field";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Conversation, conversationTitle } from "./conversation";
import { withMessage, withThread } from "./side-pane";
import { ReadCheck } from "./read-check";

/**
 * Chat (R6Chat): the channel the address names, `/chat?channel=<id>`, so
 * Back, a reload and a shared link come back to it. With none named it
 * opens where today's chat lands (the channel last open, then the
 * chapter's default) and writes that into the address. A direct
 * conversation named here moves on to Messages, as today's does.
 */
export function ChatPage() {
  const { channels, query } = useChapterChannels();
  const listed = useMemo(
    () => channels.filter((channel) => !isDirectChannel(channel)),
    [channels],
  );
  const state = useNamedConversation(
    "channels",
    listed,
    channels,
    query.isSuccess,
  );
  if (query.isError && channels.length === 0) {
    return (
      <Pane>
        <PaneBody className="fr:justify-center">
          <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
        </PaneBody>
      </Pane>
    );
  }
  if (state.kind === "open") {
    return <Conversation key={state.channel.id} channel={state.channel} />;
  }
  return <ConversationWaiting state={state.kind} />;
}

/**
 * Messages (R6DMs): direct conversations newest first, beside the one open.
 * A conversation's row shows its last line and, on your own, whether it was
 * read: one check sent, two in the chapter's colour read (#5519).
 */
export function MessagesPage() {
  const { channels, query } = useChapterChannels();
  const direct = useMemo(
    () =>
      channels.filter((channel) => isDirectChannel(channel) && !channel.hidden),
    [channels],
  );
  const viewerId = useChatViewerId();
  const names = useMemberDisplayNames();
  const latest = useChannelLatestMessages();
  const unread = useChannelUnreadCounts();
  const { pinnedIds } = useSidebarPreferences();
  const [search, setSearch] = useState("");

  const latestById = useMemo(
    () =>
      new Map(
        ((latest.data ?? []) as ChannelLatestMessage[]).map((row) => [
          row.channel_id,
          row,
        ]),
      ),
    [latest.data],
  );
  const titleOf = (channel: ChatChannel) =>
    conversationTitle(channel, viewerId, names.byId);
  const ordered = useMemo(
    () =>
      orderConversations(direct, {
        latestAt: (channel) => latestById.get(channel.id)?.created_at,
        title: (channel) => conversationTitle(channel, viewerId, names.byId),
        pinned: (channel) => pinnedIds.has(channel.id),
      }),
    [direct, latestById, viewerId, names.byId, pinnedIds],
  );
  const shown = search.trim()
    ? ordered.filter((channel) =>
        optionMatchesSearch({ label: titleOf(channel) }, search),
      )
    : ordered;
  const counts = sidebarUnreadCounts({
    data: unread.data,
    isError: unread.isError,
  });

  // A narrow window has room for one column beside the sidebar (R15Shell):
  // the list, or the conversation open from it with a back arrow. With none
  // named it shows the list rather than landing on one.
  const single = useWindowForm() !== "wide";
  const state = useNamedConversation(
    "direct",
    ordered,
    channels,
    query.isSuccess,
    !single,
  );
  const open = state.kind === "open" ? state.channel : null;
  const router = useRouter();

  if (single && open) {
    return (
      <Conversation
        key={open.id}
        channel={open}
        back={{
          to: MESSAGES_PAGE_WORDS.title,
          onBack: () => router.push(CONVERSATION_PATHS.direct),
        }}
      />
    );
  }

  return (
    <>
      <Pane width={single ? "fill" : "list"}>
        <PaneHeader title={MESSAGES_PAGE_WORDS.title} />
        <div className="fr:px-3.5 fr:pb-2">
          <SearchField
            size="small"
            value={search}
            onChange={setSearch}
            placeholder={MESSAGES_PAGE_WORDS.search}
          />
        </div>
        <PaneBody className="fr:gap-0 fr:px-3.5">
          {query.isError && channels.length === 0 ? (
            <ErrorCard
              title={MESSAGES_PAGE_WORDS.failed}
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          ) : query.isPending ? (
            <Skeleton label={MESSAGES_PAGE_WORDS.loading}>
              <SkeletonRow lead="person" />
              <SkeletonRow lead="person" />
              <SkeletonRow lead="person" />
            </Skeleton>
          ) : shown.length === 0 ? (
            <EmptyLine>
              {search.trim()
                ? MESSAGES_PAGE_WORDS.noMatch
                : MESSAGES_PAGE_WORDS.none}
            </EmptyLine>
          ) : (
            <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:p-0">
              {shown.map((channel) => {
                const row = latestById.get(channel.id);
                const other =
                  channel.type === "DM"
                    ? otherMemberId(channel, viewerId)
                    : null;
                const title = titleOf(channel);
                const isUnread =
                  (counts?.get(channel.id)?.unreadCount ?? 0) > 0;
                const status = conversationReadStatus(row, viewerId);
                const line = row
                  ? channelPreviewLine(row, {
                      isOneToOne: channel.type === "DM",
                      viewerId,
                      nameOf: (author) =>
                        resolveAuthorName(author, names.nameFor),
                      fallbackLabel: (author) =>
                        resolveAuthorLabel(author, names.nameFor, null),
                    })
                  : NO_MESSAGES_PREVIEW;
                const current = open?.id === channel.id;
                return (
                  <li key={channel.id}>
                    <button
                      type="button"
                      aria-current={current ? "page" : undefined}
                      onClick={() =>
                        router.push(chatAddress(channel.id, "direct"))
                      }
                      className={cn(
                        "fr:flex fr:h-row-large fr:w-full fr:cursor-pointer fr:items-center fr:gap-3 fr:rounded-control fr:border-0 fr:px-2.5 fr:text-left fr:text-text",
                        current
                          ? "fr:bg-fill-active"
                          : "fr:bg-transparent fr:hover:bg-fill-hover",
                        FOCUS_CLASS,
                      )}
                    >
                      <Face
                        name={title}
                        src={other ? names.avatarFor(other) : null}
                        tint={other ? names.avatarTintFor(other) : null}
                        size="medium"
                      />
                      <span className="fr:min-w-0 fr:flex-1">
                        <span
                          className={cn(
                            "fr:block fr:truncate fr:text-label",
                            isUnread ? "fr:font-semibold" : "fr:font-regular",
                          )}
                        >
                          {title}
                        </span>
                        <span
                          className={cn(
                            "fr:flex fr:items-center fr:gap-1.5 fr:text-meta",
                            isUnread ? "fr:text-text" : "fr:text-text-muted",
                          )}
                        >
                          {status ? <ReadCheck status={status} /> : null}
                          <span className="fr:truncate">{line}</span>
                        </span>
                      </span>
                      {isUnread ? <UnreadDot /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </PaneBody>
      </Pane>
      {single ? null : open ? (
        <Conversation key={open.id} channel={open} />
      ) : (
        <Pane>
          <PaneBody className="fr:items-center fr:justify-center">
            <EmptyLine>
              {state.kind === "gone"
                ? CHANNEL_VIEW_WORDS.gone
                : MESSAGES_PAGE_WORDS.pick}
            </EmptyLine>
          </PaneBody>
        </Pane>
      )}
    </>
  );
}

/** The chapter's conversations, as the sidebar reads them. */
function useChapterChannels() {
  const query = useChannels();
  const channels = useMemo(
    () => (Array.isArray(query.data) ? (query.data as ChatChannel[]) : []),
    [query.data],
  );
  return { channels, query };
}

/**
 * Direct conversations as Messages lists them: newest first, and those the
 * member pinned ahead of the rest (the sort is stable).
 */
export function orderConversations<T extends { id: string }>(
  conversations: readonly T[],
  by: {
    latestAt: (conversation: T) => string | undefined;
    title: (conversation: T) => string;
    pinned: (conversation: T) => boolean;
  },
): T[] {
  return [...conversations]
    .sort(compareLatestFirst<T>(by.latestAt, by.title))
    .sort((a, b) => Number(!by.pinned(a)) - Number(!by.pinned(b)));
}

/** What a chat page shows for its address. */
export type ConversationState =
  /** The list, or who is signed in, is still loading. */
  | { kind: "waiting" }
  /** Nothing is named and there is nothing to land on. */
  | { kind: "none" }
  /** The named conversation isn't in the member's list. */
  | { kind: "gone" }
  /** Nothing is named: open this one and say so in the address. */
  | { kind: "land"; channelId: string }
  /** Named on the other page: a direct one on chat, or a channel on Messages. */
  | { kind: "move"; channelId: string; view: ChatView }
  | { kind: "open"; channel: ChatChannel };

/**
 * Which conversation a chat page shows, as today's chat decides it. A
 * conversation is named by its id, or by its name as today's links may.
 * With none named, chat lands on the channel last open, then the chapter's
 * default; Messages lands only on the member's own last conversation,
 * since opening one they didn't pick would mark it read. Landing waits for
 * the member, whose last conversation it reads.
 */
export function conversationState(input: {
  view: ChatView;
  named: string | null;
  /** The member's conversations have answered. */
  loaded: boolean;
  /** Whether a bare address lands on one (not in a narrow window). */
  land: boolean;
  /** The conversations this page can land on. */
  candidates: readonly ChatChannel[];
  all: readonly ChatChannel[];
  /** The member's last conversation of this kind, `undefined` while unknown. */
  last: string | null | undefined;
}): ConversationState {
  if (!input.loaded) return { kind: "waiting" };
  if (input.named) {
    const channel =
      input.all.find((entry) => entry.id === input.named) ??
      input.all.find((entry) => entry.name === input.named);
    if (!channel) return { kind: "gone" };
    const kind: ChatView = isDirectChannel(channel) ? "direct" : "channels";
    return kind === input.view
      ? { kind: "open", channel }
      : { kind: "move", channelId: channel.id, view: kind };
  }
  if (!input.land) return { kind: "none" };
  if (input.last === undefined) return { kind: "waiting" };
  const landing =
    input.view === "direct"
      ? lastChannelLandingId(input.candidates, input.last)
      : landingChannelId(input.candidates, input.last);
  return landing ? { kind: "land", channelId: landing } : { kind: "none" };
}

/**
 * The conversation the address names on a page, or where the page lands
 * with none named. Tells the sidebar what is open, and remembers it as the
 * last one of its kind.
 */
function useNamedConversation(
  view: ChatView,
  candidates: readonly ChatChannel[],
  all: readonly ChatChannel[],
  loaded: boolean,
  land = true,
): ConversationState {
  const params = useSearchParams();
  const router = useRouter();
  const named = params.get(CHANNEL_PARAM);
  const viewerId = useChatViewerId();
  const chapterId = useActiveChapterId();
  const { show } = useOpenChannel();
  const state = conversationState({
    view,
    named,
    loaded,
    land,
    candidates,
    all,
    last: viewerId ? readLastChannel(viewerId, chapterId, view) : undefined,
  });

  // Landing and moving replace the address, adding no step to Back. Both
  // keep the message a link named, so the conversation they end on still
  // goes to it; a move keeps the thread too, as today's chat does.
  const message = params.get(CHAT_MESSAGE_PARAM);
  const target =
    state.kind === "land"
      ? withMessage(chatAddress(state.channelId, view), message)
      : state.kind === "move"
        ? withMessage(
            withThread(
              chatAddress(state.channelId, state.view),
              params.get(CHAT_THREAD_PARAM),
            ),
            message,
          )
        : null;
  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  const id = state.kind === "open" ? state.channel.id : null;
  useEffect(() => {
    if (!id) return;
    show(id);
    return () => show(null);
  }, [id, show]);
  useEffect(() => {
    if (id && viewerId) writeLastChannel(viewerId, chapterId, id, view);
  }, [id, viewerId, chapterId, view]);

  return state;
}

/** The pane while a conversation is found, or when there is none to show. */
function ConversationWaiting({ state }: { state: ConversationState["kind"] }) {
  const line =
    state === "gone"
      ? CHANNEL_VIEW_WORDS.gone
      : state === "none"
        ? CHANNEL_LIST_WORDS.none
        : null;
  return (
    <Pane>
      <PaneBody className="fr:items-center fr:justify-center">
        {line ? (
          <EmptyLine>{line}</EmptyLine>
        ) : (
          <Skeleton label={CHANNEL_VIEW_WORDS.loading} className="fr:w-full">
            <SkeletonRow lead="person" />
            <SkeletonRow lead="person" width="long" />
          </Skeleton>
        )}
      </PaneBody>
    </Pane>
  );
}

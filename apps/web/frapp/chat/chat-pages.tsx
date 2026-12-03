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
import type { ChatView } from "@/lib/chat/chat-links";
import { readLastChannel, writeLastChannel } from "@/lib/chat/last-channel";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import {
  CHANNEL_PARAM,
  chatAddress,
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
import { ReadCheck } from "./read-check";

const CHAT_PATH = "/chat";
const MESSAGES_PATH = "/messages";

/**
 * Chat (R6Chat): the channel the address names, `/chat?channel=<id>`, so
 * Back, a reload and a shared link come back to it. With none named it
 * opens where today's chat lands (the channel last open, then the
 * chapter's default) and writes that into the address.
 */
export function ChatPage() {
  const { channels, query } = useChapterChannels();
  const listed = useMemo(
    () => channels.filter((channel) => !isDirectChannel(channel)),
    [channels],
  );
  const channel = useNamedConversation(CHAT_PATH, listed, "channels", channels);
  if (query.isError && channels.length === 0) {
    return (
      <Pane>
        <PaneBody className="fr:justify-center">
          <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
        </PaneBody>
      </Pane>
    );
  }
  if (!channel) return <ConversationWaiting gone={channel === null} />;
  return <Conversation key={channel.id} channel={channel} />;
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
  const ordered = useMemo(() => {
    const newestFirst = [...direct].sort(
      compareLatestFirst<ChatChannel>(
        (channel) => latestById.get(channel.id)?.created_at,
        (channel) => conversationTitle(channel, viewerId, names.byId),
      ),
    );
    // A conversation the member pinned leads; the sort is stable.
    return newestFirst.sort(
      (a, b) => Number(!pinnedIds.has(a.id)) - Number(!pinnedIds.has(b.id)),
    );
  }, [direct, latestById, viewerId, names.byId, pinnedIds]);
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
  const open = useNamedConversation(
    MESSAGES_PATH,
    ordered,
    "direct",
    channels,
    !single,
  );
  const router = useRouter();

  if (single && open) {
    return (
      <Conversation
        key={open.id}
        channel={open}
        back={{
          to: MESSAGES_PAGE_WORDS.title,
          onBack: () => router.push(MESSAGES_PATH),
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
                    ? ((channel.member_ids ?? []).find(
                        (id) => id !== viewerId,
                      ) ?? null)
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
                        router.push(chatAddress(channel.id, MESSAGES_PATH))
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
            <EmptyLine>{MESSAGES_PAGE_WORDS.pick}</EmptyLine>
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
 * The conversation the address names on `path`, or where the page lands
 * with none named: `undefined` while that is still being worked out, and
 * `null` for one the member's list doesn't have. Tells the sidebar what is
 * open, and remembers it as the one last open.
 */
function useNamedConversation(
  path: string,
  candidates: readonly ChatChannel[],
  view: ChatView,
  all: readonly ChatChannel[],
  /** Whether a bare address lands on a conversation, as today's chat does. */
  land = true,
): ChatChannel | null | undefined {
  const params = useSearchParams();
  const router = useRouter();
  const named = params.get(CHANNEL_PARAM);
  const viewerId = useChatViewerId();
  const chapterId = useActiveChapterId();
  const { show } = useOpenChannel();
  const loaded = all.length > 0;

  // With none named, land where today's chat lands, and say so in the
  // address without adding a step to Back.
  useEffect(() => {
    if (named || !loaded || !land) return;
    const landing = landingChannelId(
      candidates,
      readLastChannel(viewerId, chapterId, view),
    );
    if (landing) router.replace(chatAddress(landing, path));
  }, [
    named,
    loaded,
    land,
    candidates,
    viewerId,
    chapterId,
    view,
    router,
    path,
  ]);

  const channel = named ? all.find((entry) => entry.id === named) : undefined;
  const id = channel?.id ?? null;
  useEffect(() => {
    if (!id) return;
    show(id);
    writeLastChannel(viewerId, chapterId, id, view);
    return () => show(null);
  }, [id, show, viewerId, chapterId, view]);

  if (!named) return loaded && candidates.length === 0 ? null : undefined;
  if (!loaded) return undefined;
  return channel ?? null;
}

/** The pane while a conversation is found, or once it isn't there. */
function ConversationWaiting({ gone }: { gone: boolean }) {
  return (
    <Pane>
      <PaneBody className="fr:items-center fr:justify-center">
        {gone ? (
          <EmptyLine>{CHANNEL_VIEW_WORDS.gone}</EmptyLine>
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

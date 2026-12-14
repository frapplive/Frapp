"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import { Check, ExternalLink, X } from "lucide-react";
import type { components } from "@repo/api-sdk";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import { forwardedFromOf } from "@repo/chat-core/types";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import { formatDay } from "@repo/formatting";
import {
  conversationTitle,
  resolveAuthorLabel,
  useBookmarks,
  useChannelLinks,
  useChannels,
  useClearActivityLinkState,
  useMemberDisplayNames,
  useMemberThreads,
  useSetActivityLinkState,
  useUnbookmarkMessage,
  type ChannelLink,
  type MemberThread,
} from "@repo/hooks";
import { isDirectChannel, MORE_PANE_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { IconButton } from "../ui/icon-button";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/**
 * The member's own lists beside a conversation, from its More (#7590 part
 * 5, card 307's pick: "Build all, panels under More"): Saved, Threads, and a
 * channel's Links. Today's chat keeps them in the channel's menu; no board
 * draws them, so each is the pane PinnedPane is (R6's side pane: a compact
 * header with its count, then the list), its rows the shared `Row`.
 */

type PaneFrame = {
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
};

/** A pane's frame and its loading, failed and empty states. */
function ListPane({
  title,
  count,
  loading,
  failed,
  error,
  onRetry,
  empty,
  isEmpty,
  onClose,
  back,
  children,
}: PaneFrame & {
  title: string;
  count: number;
  loading: string | null;
  failed: string | null;
  error?: unknown;
  onRetry: () => void;
  empty: string;
  isEmpty: boolean;
  children: ReactNode;
}) {
  return (
    <Pane width={back ? "fill" : "side"} aria-label={title}>
      <PaneHeader
        compact
        title={title}
        // A count once there is something to count, as Pinned's.
        meta={count > 0 ? String(count) : undefined}
        back={back}
        onClose={back ? undefined : onClose}
      />
      {failed ? (
        <div className="fr:flex fr:flex-1 fr:items-center fr:justify-center fr:px-4">
          <ErrorCard title={failed} error={error} onRetry={onRetry} />
        </div>
      ) : loading ? (
        <Skeleton label={loading} className="fr:flex-1 fr:px-4 fr:pt-2">
          <SkeletonRow lead="none" width="long" />
          <SkeletonRow lead="none" />
        </Skeleton>
      ) : (
        <div className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:px-3.5 fr:pb-4">
          {isEmpty ? <EmptyLine>{empty}</EmptyLine> : <Group>{children}</Group>}
        </div>
      )}
    </Pane>
  );
}

/** A saved message, as `GET /v1/bookmarks` lists it. */
type SavedEntry = components["schemas"]["BookmarkDto"];

/**
 * Saved (#462): every message the member saved in this chapter, newest
 * first, private to them. A row opens its message in its channel, a reply
 * in its thread; one in a channel they can no longer read opens nothing and
 * says so, and its X still takes it off, the only way left to. A message
 * from someone they blocked reads as the timeline's tombstone and still
 * opens, landing on that tombstone, as the phone's list does.
 */
export function SavedPane(frame: PaneFrame) {
  const saved = useBookmarks();
  const unsave = useUnbookmarkMessage();
  const { nameFor } = useMemberDisplayNames();
  const rows: SavedEntry[] = Array.isArray(saved.data) ? saved.data : [];
  return (
    <ListPane
      {...frame}
      title={MORE_PANE_WORDS.saved}
      count={rows.length}
      loading={saved.data ? null : MORE_PANE_WORDS.savedLoading}
      failed={saved.isError && !saved.data ? MORE_PANE_WORDS.savedFailed : null}
      error={saved.error}
      onRetry={() => void saved.refetch()}
      empty={MORE_PANE_WORDS.noSaved}
      isEmpty={rows.length === 0}
    >
      {rows.map((entry) => {
        // `!== false`: an older cached answer has no such field.
        const available = entry.message_available !== false;
        // A blocked member's message comes back masked, with a sentinel for
        // its content: it reads as the thread's tombstone, as a pin does.
        const blocked = entry.message.sender_blocked === true;
        const preview = blocked
          ? TOMBSTONE_TEXT
          : replyPreviewText({
              ...entry.message,
              forwarded_from: forwardedFromOf(entry.message.forwarded_from),
            });
        return (
          <Row
            key={entry.id}
            // Greyed where the phone greys it: a tombstone, a deleted
            // message, or one there is no way back to.
            emphasis={
              blocked || entry.message.is_deleted || !available
                ? "read"
                : "normal"
            }
            title={
              available
                ? resolveAuthorLabel(entry.message, nameFor, null)
                : MORE_PANE_WORDS.unavailable
            }
            meta={
              available
                ? `${formatDay(entry.message.created_at)} · ${preview}`
                : undefined
            }
            href={
              available
                ? chatDeepLink({
                    channelId: entry.message.channel_id,
                    threadRootId: entry.message.thread_root_id ?? undefined,
                    messageId: entry.message_id,
                  })
                : undefined
            }
            trailing={
              <IconButton
                label={MORE_PANE_WORDS.removeSaved}
                size="small"
                onClick={() => unsave.mutate(entry.message_id)}
              >
                <X aria-hidden="true" />
              </IconButton>
            }
          />
        );
      })}
    </ListPane>
  );
}

/**
 * Threads (#4960): every thread the member started, replied in or was
 * mentioned in, across the channels they read, newest activity first, as
 * Slack's Threads view lists them. A row names the conversation as its own
 * header does (a channel with its "#", a group by its name or its people)
 * and the parent's words, then its replies; one with replies new to them is bold, its count
 * in its meta. It opens the thread beside its channel. Read again each time
 * it opens.
 */
export function ThreadsPane(frame: PaneFrame) {
  const threads = useMemberThreads();
  const channels = useChannels();
  const viewerId = useChatViewerId();
  const { byId } = useMemberDisplayNames();
  const { refetch } = threads;
  useEffect(() => {
    void refetch();
  }, [refetch]);
  const placeOf = useMemo(() => {
    const byChannel = new Map<string, ChatChannel>();
    for (const channel of (Array.isArray(channels.data)
      ? channels.data
      : []) as ChatChannel[]) {
      byChannel.set(channel.id, channel);
    }
    return (id: string): string | null => {
      const channel = byChannel.get(id);
      if (!channel) return null;
      return isDirectChannel(channel)
        ? conversationTitle(channel, viewerId, byId)
        : `# ${channel.name}`;
    };
  }, [channels.data, viewerId, byId]);
  const rows: MemberThread[] = threads.data ?? [];
  return (
    <ListPane
      {...frame}
      title={MORE_PANE_WORDS.threads}
      count={rows.length}
      loading={threads.data ? null : MORE_PANE_WORDS.threadsLoading}
      failed={
        threads.isError && !threads.data ? MORE_PANE_WORDS.threadsFailed : null
      }
      error={threads.error}
      onRetry={() => void threads.refetch()}
      empty={MORE_PANE_WORDS.noThreads}
      isEmpty={rows.length === 0}
    >
      {rows.map((thread) => {
        const place = placeOf(thread.channel_id);
        const words = replyPreviewText({
          ...thread.root,
          forwarded_from: forwardedFromOf(thread.root.forwarded_from),
        });
        const facts = [
          MORE_PANE_WORDS.replies(thread.reply_count),
          thread.unread_count > 0
            ? MORE_PANE_WORDS.newReplies(thread.unread_count)
            : null,
        ].filter(Boolean);
        return (
          <Row
            key={thread.thread_root_id}
            emphasis={thread.unread_count > 0 ? "unread" : "read"}
            title={place ? `${place} · ${words}` : words}
            meta={facts.join(" · ")}
            href={chatDeepLink({
              channelId: thread.channel_id,
              threadRootId: thread.thread_root_id,
            })}
          />
        );
      })}
    </ListPane>
  );
}

/**
 * A channel's Links (#5779, #5809): the sign-up links posted in it, newest
 * first, where Discord keeps a channel's links. A row opens the form in a
 * new tab, and its check marks it done for the member, or takes the mark
 * back; one they hid reads as done. Marks are the member's own.
 */
export function LinksPane({
  channelId,
  ...frame
}: PaneFrame & { channelId: string }) {
  const links = useChannelLinks(channelId);
  const markDone = useSetActivityLinkState("done");
  const clear = useClearActivityLinkState();
  const rows: ChannelLink[] = links.data ?? [];
  return (
    <ListPane
      {...frame}
      title={MORE_PANE_WORDS.links}
      count={rows.length}
      loading={links.data ? null : MORE_PANE_WORDS.linksLoading}
      failed={links.isError && !links.data ? MORE_PANE_WORDS.linksFailed : null}
      error={links.error}
      onRetry={() => void links.refetch()}
      empty={MORE_PANE_WORDS.noLinks}
      isEmpty={rows.length === 0}
    >
      {rows.map((link) => {
        const done = link.state !== null;
        return (
          <Row
            key={link.id}
            lead={
              <ExternalLink aria-hidden="true" className="fr:size-icon-small" />
            }
            emphasis={done ? "read" : "normal"}
            title={link.title ?? link.host}
            meta={[
              link.posted_by_name,
              formatDay(link.posted_at),
              done ? MORE_PANE_WORDS.done : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            onOpen={() => window.open(link.url, "_blank", "noopener")}
            trailing={
              <IconButton
                label={MORE_PANE_WORDS.markDone}
                size="small"
                aria-pressed={done}
                onClick={() =>
                  done ? clear.mutate(link.id) : markDone.mutate(link.id)
                }
              >
                <Check aria-hidden="true" />
              </IconButton>
            }
          />
        );
      })}
    </ListPane>
  );
}

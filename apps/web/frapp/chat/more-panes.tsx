"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import {
  useChannelLinks,
  useChannels,
  useClearActivityLinkState,
  useMemberDisplayNames,
  useMemberThreads,
  useSetActivityLinkState,
  useUnbookmarkMessage,
  useBookmarks,
} from "@repo/hooks";
import {
  linkListRows,
  savedListRows,
  threadListRows,
  threadPlaceOf,
} from "@repo/hooks/chat-lists";
import { MORE_PANE_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { IconButton } from "../ui/icon-button";
import { cn } from "../ui/cn";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";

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
  // The pane's one edge: its own in a side pane, `panePad` when it fills (#6769).
  const edgeClass = paneEdgeClass(back ? "fill" : "side");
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
        <div className={cn("fr:flex fr:flex-1 fr:items-center fr:justify-center", edgeClass)}>
          <ErrorCard title={failed} error={error} onRetry={onRetry} />
        </div>
      ) : loading ? (
        <Skeleton label={loading} className={cn("fr:flex-1 fr:pt-2", edgeClass)}>
          <SkeletonRow lead="none" width="long" />
          <SkeletonRow lead="none" />
        </Skeleton>
      ) : (
        <div data-scroll-gutter className={cn("fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pb-4", edgeClass)}>
          {isEmpty ? <EmptyLine>{empty}</EmptyLine> : <Group>{children}</Group>}
        </div>
      )}
    </Pane>
  );
}

/**
 * Saved (#462): every message the member saved in this chapter, newest
 * first, private to them. A row opens its message in its channel, a reply
 * in its thread; one in a channel they can no longer read opens nothing and
 * says so, and its X still takes it off, the only way left to. What a row
 * says is `savedListRows`, the phone's too.
 */
export function SavedPane(frame: PaneFrame) {
  const saved = useBookmarks();
  const unsave = useUnbookmarkMessage();
  const { nameFor } = useMemberDisplayNames();
  const rows = savedListRows(
    Array.isArray(saved.data) ? saved.data : [],
    nameFor,
  );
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
      {rows.map((row) => (
        <Row
          key={row.key}
          emphasis={row.emphasis}
          title={row.title}
          meta={row.meta}
          href={row.target ? chatDeepLink(row.target) : undefined}
          trailing={
            <IconButton
              label={MORE_PANE_WORDS.removeSaved}
              size="small"
              onClick={() => unsave.mutate(row.messageId)}
            >
              <S.close aria-hidden="true" />
            </IconButton>
          }
        />
      ))}
    </ListPane>
  );
}

/**
 * Threads (#4960): every thread the member started, replied in or was
 * mentioned in, across the channels they read, newest activity first, as
 * Slack's Threads view lists them (`threadListRows`, the phone's too). It
 * opens the thread beside its channel. Read again each time it opens.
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
  const placeOf = useMemo(
    () =>
      threadPlaceOf(
        (Array.isArray(channels.data) ? channels.data : []) as ChatChannel[],
        viewerId,
        byId,
      ),
    [channels.data, viewerId, byId],
  );
  const rows = threadListRows(threads.data ?? [], placeOf);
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
      {rows.map((row) => (
        <Row
          key={row.key}
          emphasis={row.emphasis}
          title={row.title}
          meta={row.meta}
          href={row.target ? chatDeepLink(row.target) : undefined}
        />
      ))}
    </ListPane>
  );
}

/**
 * A channel's Links (#5779, #5809): the sign-up links posted in it, newest
 * first, where Discord keeps a channel's links (`linkListRows`). A row
 * opens the form in a new tab, and its check marks it done for the member,
 * or takes the mark back; one they hid reads as done.
 */
export function LinksPane({
  channelId,
  ...frame
}: PaneFrame & { channelId: string }) {
  const links = useChannelLinks(channelId);
  const markDone = useSetActivityLinkState("done");
  const clear = useClearActivityLinkState();
  const rows = linkListRows(links.data ?? []);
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
      {rows.map((row) => (
        <Row
          key={row.key}
          lead={<S.opens aria-hidden="true" className="fr:size-icon-small" />}
          emphasis={row.done ? "read" : "normal"}
          title={row.title}
          meta={row.meta}
          onOpen={() => window.open(row.url, "_blank", "noopener")}
          trailing={
            <IconButton
              label={MORE_PANE_WORDS.markDone}
              size="small"
              aria-pressed={row.done}
              onClick={() =>
                row.done ? clear.mutate(row.id) : markDone.mutate(row.id)
              }
            >
              <S.check aria-hidden="true" />
            </IconButton>
          }
        />
      ))}
    </ListPane>
  );
}

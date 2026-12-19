"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomClientId } from "@repo/api-sdk";
import type { MentionPick, MentionRolePick } from "@repo/validation";
import { memberThreadKeys, useFrappClient } from "@repo/hooks";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import {
  chatRealtime,
  NO_TYPING_USERS,
  POLL_INTERVAL_MS,
  type ConnectionStatus,
} from "@repo/chat-core/realtime-manager";
import {
  applyThreadRealtimeRow,
  backfillThreadReplies,
  chatFollowedThreadsKey,
  chatThreadKey,
  chatThreadRepliesKey,
  discardThreadReply,
  fetchThread,
  loadThreadReplies,
  markThreadRead,
  outgoingGifOf,
  sendThreadReply,
  setThreadFollow,
  type ThreadFollowChoice,
  type ThreadMeta,
} from "@repo/chat-core/threads";
import {
  normalizeRow,
  type ChannelCache,
  type ChatMessage,
  type OutgoingGif,
} from "@repo/chat-core/types";
import {
  cacheFromPage,
  emptyCache,
  selectMessages,
} from "@repo/chat-core/cache";
import { getRealtimeClient } from "@/lib/realtime/supabase-realtime";

/**
 * A failed thread reply's `@` picks, by its client id, until it sends or is
 * discarded (#3835, #6532): the row keeps only its text, and Retry sends them
 * again. Held for the app's life, not the panel's, as the failed row is held
 * in the query cache: closing and reopening the thread, or the panel moving,
 * remounts the hook, and Retry must still carry them.
 */
const failedReplyPicks = new Map<string, readonly MentionPick[]>();
/** The roles a failed reply was sent with, for its Retry (#7614). */
const failedReplyRoles = new Map<string, readonly MentionRolePick[]>();
/** The uploaded attachment claims a failed reply was sent with, for its Retry. */
const failedReplyAttachments = new Map<string, readonly OutboxAttachment[]>();

/**
 * One open message thread (#3785): its parent, its replies, the viewer's
 * follow, who is typing in it, and the writes.
 *
 * The replies live in their own cache, fed by this hook's read and by the
 * realtime manager's `onThreadReply` (the timeline drops thread rows). The
 * listener is removed on unmount, and the channel topic itself stays the open
 * channel's: this never subscribes or re-keys it (`realtime-resilience`
 * rules 1 and 2). After a gap (reconnect, polling) the newest page is read
 * again and merged, the timeline's backfill rule for this cache.
 */
export function useMessageThread(
  channelId: string,
  rootId: string,
  viewerId: string | null,
) {
  const queryClient = useQueryClient();
  const api = useFrappClient();
  // Reactions and votes are read under the member's own session, as the
  // timeline reads them (#4034).
  const supabase = useMemo(() => getRealtimeClient(), []);
  const repliesKey = useMemo(
    () => chatThreadRepliesKey(channelId, rootId),
    [channelId, rootId],
  );
  const metaKey = useMemo(
    () => chatThreadKey(channelId, rootId),
    [channelId, rootId],
  );
  const [hasOlder, setHasOlder] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);

  const [connection, setConnection] = useState<ConnectionStatus>("live");
  useEffect(() => chatRealtime.subscribeStatus(setConnection), []);

  const meta = useQuery({
    queryKey: metaKey,
    queryFn: () => fetchThread(api, channelId, rootId, supabase),
    // Every open reads afresh: nothing feeds a closed thread's cache.
    staleTime: 0,
  });

  // The first read of this mount sets "Load earlier replies"; every later one
  // (a poll, a reconnect, a refocus) only fills the gap since the newest held
  // reply, and never turns that control back on. A first read counts once it
  // lands, and only for the cache it landed in: after a failed one, or a
  // cache cleared under the open panel, a live reply's one-reply cache is
  // read in full again rather than gap-filled alone (#7421).
  const readInto = useRef<object | null>(null);
  const replies = useQuery({
    queryKey: repliesKey,
    queryFn: async () => {
      const held = queryClient.getQueryData<ChannelCache>(repliesKey);
      const query =
        queryClient
          .getQueryCache()
          .find({ queryKey: repliesKey, exact: true }) ?? null;
      const first = query === null || readInto.current !== query;
      if (first && !held?.order.length) {
        const page = await loadThreadReplies(
          queryClient,
          api,
          channelId,
          rootId,
          undefined,
          supabase,
        );
        setHasOlder(page.hasMore);
      } else {
        await backfillThreadReplies(
          queryClient,
          api,
          channelId,
          rootId,
          supabase,
        );
        // Reopened over a cache this mount didn't page: older replies may
        // remain. One read of them settles it now, rather than leaving the
        // timeline to page them in, which it does only once the list has
        // scrolled, and a short thread never scrolls (#4034).
        if (first) {
          const cache = queryClient.getQueryData<ChannelCache>(repliesKey);
          const oldest = cache?.order
            .map((key) => cache.byId[key])
            .find((message) => message?._status === "confirmed");
          if (oldest) {
            try {
              const page = await loadThreadReplies(
                queryClient,
                api,
                channelId,
                rootId,
                oldest.created_at,
                supabase,
              );
              setHasOlder(page.hasMore);
            } catch {
              // The held replies still show; the timeline offers the rest
              // once the member scrolls to the top.
              setHasOlder(true);
            }
          }
        }
      }
      readInto.current = query;
      return queryClient.getQueryData<ChannelCache>(repliesKey) ?? emptyCache();
    },
    // A closed thread's cache missed whatever was posted meanwhile.
    staleTime: 0,
    // Polling fallback (rule 5): while the manager polls the channel, this
    // reads the thread's gap on the same beat.
    refetchInterval: connection === "polling" ? POLL_INTERVAL_MS : false,
  });

  // Live rows, for as long as the panel is open.
  useEffect(
    () =>
      chatRealtime.onThreadReply(channelId, (row, event) =>
        applyThreadRealtimeRow(queryClient, channelId, rootId, row, event),
      ),
    [channelId, rootId, queryClient],
  );

  // A gap ended: read everything after the newest held reply.
  const previousConnection = useRef(connection);
  useEffect(() => {
    const before = previousConnection.current;
    previousConnection.current = connection;
    if (connection === "live" && before !== "live") {
      void queryClient.invalidateQueries({ queryKey: repliesKey, exact: true });
      // And the parent, whose read the panel draws while the timeline
      // doesn't hold it: its edits and reactions in the gap missed it.
      void queryClient.invalidateQueries({ queryKey: metaKey, exact: true });
    }
  }, [connection, queryClient, repliesKey, metaKey]);

  // Who is typing in this thread, re-read on each status ping like the
  // channel's line; the manager hands back the same array while unchanged.
  const [typingUsers, setTypingUsers] =
    useState<readonly string[]>(NO_TYPING_USERS);
  useEffect(() => {
    const refresh = () =>
      setTypingUsers(chatRealtime.getTypingUsers(channelId, rootId));
    refresh();
    return chatRealtime.subscribeStatus(refresh);
  }, [channelId, rootId]);

  const cache = replies.data;
  // Through the order check every list reads (#7581).
  const messages = useMemo<ChatMessage[]>(() => selectMessages(cache), [cache]);

  // Read through the newest confirmed reply the panel shows, once per new
  // reply. Best-effort: a failure leaves the thread unread, which the next
  // open fixes.
  const newestId = [...messages]
    .reverse()
    .find((m) => m._status === "confirmed")?.id;
  const metaLoaded = !!meta.data;
  useEffect(() => {
    if (!metaLoaded) return;
    void markThreadRead(api, channelId, rootId)
      // The thread card's "2 new" re-reads once the server has the cursor.
      .then(() =>
        Promise.all([
          queryClient.invalidateQueries({
            queryKey: chatFollowedThreadsKey(channelId),
          }),
          // And All threads' unread mark (#4960), in every chapter's cache.
          queryClient.invalidateQueries({ queryKey: memberThreadKeys.all }),
        ]),
      )
      .catch(() => undefined);
  }, [api, queryClient, channelId, rootId, metaLoaded, newestId]);

  // The parent with its reactions and votes folded in, as a cache row is.
  const root = useMemo<ChatMessage | null>(() => {
    if (!meta.data) return null;
    const { root: raw, root_actions: actions } = meta.data;
    if (!actions?.length) return normalizeRow(raw);
    const folded = cacheFromPage([raw], actions);
    return folded.byId[raw.id] ?? normalizeRow(raw);
  }, [meta.data]);

  const loadOlder = useCallback(async () => {
    const oldest = messages.find((message) => message._status === "confirmed");
    if (!oldest || isLoadingOlder) return { error: null };
    setIsLoadingOlder(true);
    // Resolves with the failure rather than rejecting, so a click handler
    // can say so (`void` on a rejection would be an unhandled one).
    try {
      const page = await loadThreadReplies(
        queryClient,
        api,
        channelId,
        rootId,
        oldest.created_at,
        supabase,
      );
      setHasOlder(page.hasMore);
      return { error: null as string | null };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : "Couldn't load replies",
      };
    } finally {
      setIsLoadingOlder(false);
    }
  }, [messages, isLoadingOlder, queryClient, api, channelId, rootId, supabase]);

  const patchFollow = useCallback(
    (state: ThreadMeta["follow_state"]) =>
      queryClient.setQueryData<ThreadMeta>(metaKey, (prev) =>
        prev ? { ...prev, follow_state: state } : prev,
      ),
    [queryClient, metaKey],
  );

  const setFollow = useCallback(
    async (choice: ThreadFollowChoice) => {
      const state = await setThreadFollow(api, channelId, rootId, choice);
      patchFollow(state);
    },
    [api, channelId, rootId, patchFollow],
  );

  const send = useCallback(
    async (
      content: string,
      clientMessageId?: string,
      mentionPicks?: readonly MentionPick[],
      gif?: OutgoingGif | null,
      rolePicks?: readonly MentionRolePick[],
      attachments?: readonly OutboxAttachment[],
    ) => {
      if (!viewerId) return { error: "You're signed out." };
      // The id is minted here, not in `sendThreadReply`, so a failed reply's
      // picks and attachments can be held for its Retry (#3835).
      const clientId = clientMessageId ?? randomClientId();
      const picks = mentionPicks ?? failedReplyPicks.get(clientId);
      if (picks?.length) failedReplyPicks.set(clientId, picks);
      const roles = rolePicks ?? failedReplyRoles.get(clientId);
      if (roles?.length) failedReplyRoles.set(clientId, roles);
      const files = attachments ?? failedReplyAttachments.get(clientId);
      if (files?.length) failedReplyAttachments.set(clientId, files);
      const result = await sendThreadReply(queryClient, api, {
        channelId,
        rootId,
        senderId: viewerId,
        content,
        clientMessageId: clientId,
        mentionPicks: picks,
        rolePicks: roles,
        attachments: files,
        gif,
      });
      if (!result.error) {
        failedReplyPicks.delete(clientId);
        failedReplyRoles.delete(clientId);
        failedReplyAttachments.delete(clientId);
      }
      // Replying follows the thread (the server's rule); show it now.
      if (!result.error && !meta.data?.follow_state) patchFollow("following");
      return result;
    },
    [viewerId, queryClient, api, channelId, rootId, meta.data, patchFollow],
  );

  /** A GIF from the picker as its own reply (#4657); the draft stays. */
  const sendGif = useCallback(
    (gif: OutgoingGif) => send("", undefined, undefined, gif),
    [send],
  );

  // A failed reply's Retry, by the row's client id: the same content (or
  // GIF, whose optimistic row kept the picker's token) under the same id, so
  // the server dedupes a send that did land.
  const retry = useCallback(
    (clientMessageId: string) => {
      const row = messages.find(
        (message) => message.client_message_id === clientMessageId,
      );
      if (!row) return Promise.resolve({ error: null as string | null });
      return send(
        row.content,
        clientMessageId,
        undefined,
        outgoingGifOf(row.gif),
      );
    },
    [messages, send],
  );

  const discard = useCallback(
    (clientMessageId: string) => {
      failedReplyPicks.delete(clientMessageId);
      failedReplyRoles.delete(clientMessageId);
      failedReplyAttachments.delete(clientMessageId);
      discardThreadReply(queryClient, channelId, rootId, clientMessageId);
    },
    [queryClient, channelId, rootId],
  );

  const emitTyping = useCallback(() => {
    if (!viewerId) return;
    chatRealtime.emitTyping(channelId, viewerId, undefined, rootId);
  }, [channelId, rootId, viewerId]);

  return {
    root,
    followState: meta.data?.follow_state ?? null,
    metaError: meta.error,
    isLoading: meta.isLoading || replies.isLoading,
    /**
     * A read of the replies is out, the first or a later one: a reopened
     * thread reads its gap, and maybe an older page, over what it held.
     */
    isReadingReplies: replies.isFetching,
    repliesError: replies.error,
    retryLoad: () => {
      void meta.refetch();
      void replies.refetch();
    },
    /**
     * Re-reads the parent after a write to it. The parent is a channel
     * message, so the write patched the timeline's cache, which holds it only
     * while it is in the loaded window; the panel calls this, once the write
     * has settled, only when it doesn't.
     */
    refreshRoot: () => {
      void meta.refetch();
    },
    messages,
    hasOlder,
    isLoadingOlder,
    loadOlder,
    typingUsers,
    setFollow,
    send,
    sendGif,
    retry,
    discard,
    emitTyping,
  };
}

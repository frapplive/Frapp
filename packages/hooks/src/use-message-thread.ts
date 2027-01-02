import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { MentionPick, MentionRolePick } from "@repo/validation";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import {
  chatRealtime,
  NO_TYPING_USERS,
  POLL_INTERVAL_MS,
  type ConnectionStatus,
} from "@repo/chat-core/realtime-manager";
import {
  applyThreadRealtimeRow,
  chatFollowedThreadsKey,
  chatThreadKey,
  chatThreadRepliesKey,
  discardThreadReply,
  markThreadRead,
  outgoingGifOf,
  sendThreadReply,
  setThreadFollow,
  type ThreadFollowChoice,
  type ThreadMeta,
} from "@repo/chat-core/threads";
import {
  normalizeRow,
  type ChatMessage,
  type OutgoingGif,
} from "@repo/chat-core/types";
import { cacheFromPage, selectMessages } from "@repo/chat-core/cache";
import { announceTyping } from "./announce-typing";
import { useChannelOnScreen } from "./channel-on-screen";
import { memberThreadKeys } from "./member-threads";
import {
  readThreadPage,
  threadHasOlder,
  threadParentRead,
  threadRepliesRead,
  type ThreadActionsClient,
} from "./thread-reads";
import { useFrappClient } from "./use-frapp-client";

const onStatus = (onChange: () => void) =>
  chatRealtime.subscribeStatus(onChange);
const isClosed = () => chatRealtime.isPaused();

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
 *
 * Both apps' open thread runs on this (#8783). Each passes its own Supabase
 * client from its `lib/chat/use-message-thread.ts`. The client is not part of
 * any read's key: handing over a different one reads nothing again.
 */
export function useMessageThread(
  channelId: string,
  rootId: string,
  viewerId: string | null,
  /**
   * Reactions and votes are read under the member's own session, as the
   * timeline reads them (#4034). Without a client every reply opens without
   * the ones it already has (#4297).
   */
  supabase: ThreadActionsClient,
  /**
   * Whether the thread is on screen. Kept mounted under something else, or on
   * a page nobody has looked at, it isn't read and its pushes go out.
   */
  seen: boolean,
) {
  useChannelOnScreen(channelId, seen);
  const queryClient = useQueryClient();
  const api = useFrappClient();
  const repliesKey = useMemo(
    () => chatThreadRepliesKey(channelId, rootId),
    [channelId, rootId],
  );
  const metaKey = useMemo(
    () => chatThreadKey(channelId, rootId),
    [channelId, rootId],
  );
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);

  const [connection, setConnection] = useState<ConnectionStatus>("live");
  useEffect(() => chatRealtime.subscribeStatus(setConnection), []);
  // The phone's app is closed: what the thread missed, and what it says was
  // read, waits for the member to be back.
  const closed = useSyncExternalStore(onStatus, isClosed, isClosed);

  const meta = useQuery(threadParentRead(api, channelId, rootId, supabase));

  const replies = useQuery({
    ...threadRepliesRead(queryClient, api, channelId, rootId, supabase),
    // Polling fallback (rule 5): while the manager polls the channel, this
    // reads the thread's gap on the same beat.
    refetchInterval: connection === "polling" ? POLL_INTERVAL_MS : false,
  });
  // Told by whichever read paged the cache, which may be one that went out
  // before this thread was on screen (`readThreadAhead`).
  const subscribeCache = useCallback(
    (onChange: () => void) => queryClient.getQueryCache().subscribe(onChange),
    [queryClient],
  );
  const readHasOlder = useCallback(
    () => threadHasOlder(queryClient, channelId, rootId),
    [queryClient, channelId, rootId],
  );
  const hasOlder = useSyncExternalStore(
    subscribeCache,
    readHasOlder,
    readHasOlder,
  );

  // Live rows, for as long as the panel is open.
  useEffect(
    () =>
      chatRealtime.onThreadReply(channelId, (row, event) =>
        applyThreadRealtimeRow(queryClient, channelId, rootId, row, event),
      ),
    [channelId, rootId, queryClient],
  );

  // A gap ended: read everything after the newest held reply.
  const gap = useRef(false);
  useEffect(() => {
    if (connection !== "live") gap.current = true;
    else if (gap.current && !closed) {
      gap.current = false;
      void queryClient.invalidateQueries({ queryKey: repliesKey, exact: true });
      // And the parent, whose read the panel draws while the timeline
      // doesn't hold it: its edits and reactions in the gap missed it.
      void queryClient.invalidateQueries({ queryKey: metaKey, exact: true });
    }
  }, [connection, closed, queryClient, repliesKey, metaKey]);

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
  const readThrough = useRef("");
  useEffect(() => {
    const through = `${channelId}/${rootId}/${newestId ?? ""}`;
    if (!metaLoaded || !seen || closed) return;
    if (readThrough.current === through) return;
    readThrough.current = through;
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
  }, [api, queryClient, channelId, rootId, metaLoaded, newestId, seen, closed]);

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
      await readThreadPage(
        queryClient,
        api,
        channelId,
        rootId,
        oldest.created_at,
        supabase,
      );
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
      const result = await sendThreadReply(queryClient, api, {
        channelId,
        rootId,
        senderId: viewerId,
        content,
        clientMessageId,
        mentionPicks,
        rolePicks,
        attachments,
        gif,
      });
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
      discardThreadReply(queryClient, channelId, rootId, clientMessageId);
    },
    [queryClient, channelId, rootId],
  );

  const emitTyping = useCallback(() => {
    if (!viewerId) return;
    announceTyping(queryClient, channelId, viewerId, rootId);
  }, [queryClient, channelId, rootId, viewerId]);

  return {
    root,
    /** The channel's realtime transport, for the app-wide pill (rule 5). */
    connection,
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

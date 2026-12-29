import { useEffect } from "react";
import { hashKey, useQueryClient, type Query } from "@tanstack/react-query";
import { statusOf } from "@repo/api-sdk";
import { selectMessages } from "@repo/chat-core/cache";
import {
  TAIL_ROW_FORMAT,
  toCacheableActions,
  toCacheableRows,
} from "@repo/chat-core/first-chunk";
import {
  chatMessagesChannelId,
  chatMessagesKey,
  type ChannelCache,
} from "@repo/chat-core/types";
import { CHANNEL_LIST_KEY, chatBlockKeys } from "@repo/hooks";
import {
  configureKeptChatBackgrounds,
  hydrateKeptChatBackgrounds,
} from "@repo/hooks/kept-chat-backgrounds";
import { useAuthSession } from "@/lib/auth-session";
import {
  firstPaintGeneration,
  readFirstPaint,
  seedFirstPaint,
  sweepOtherScopes,
  withTail,
  withoutTail,
  writeKeptBackgrounds,
  writeKeptBlockFloor,
  writeKeptChannels,
  writeKeptMe,
  writeKeptTails,
  type KeptTail,
} from "./first-paint-cache";
import { holdBlockFloor } from "./kept-block-floor";

/**
 * How a busy timeline's tail is rewritten: once it has settled for
 * `debounceMs`, and at least every `maxWaitMs` while messages keep arriving
 * (web's `TAIL_WRITE_TIMING`, `use-first-chunk-cache.ts`).
 */
export const TAIL_WRITE_TIMING = { debounceMs: 1_000, maxWaitMs: 5_000 };

const ME_HASH = hashKey(["user", "me"]);
const CHANNELS_HASH = hashKey(CHANNEL_LIST_KEY);

/** A timeline read the member can no longer make: its kept tail goes. */
function refused(error: unknown): boolean {
  const status = statusOf(error);
  return status === 403 || status === 404;
}

/** The channels a channel-list answer names. */
function channelIds(list: unknown): ReadonlySet<string> {
  return new Set(
    Array.isArray(list)
      ? list.map((row: { id?: unknown } | null) => String(row?.id))
      : [],
  );
}

/**
 * Seeds the query cache from what the phone kept of chat at launch, and keeps
 * the server's answers for the next one (`first-paint-cache.ts`, #5768).
 * Mounted once, first in `components/app-runtime.tsx`, above the screens, so
 * the seed lands before chat home and the thread mount on it, and its
 * listener is on the query cache before any fetch of the same commit starts.
 *
 * **Only answers fetched under the current scope are kept.** A sign-out, an
 * account swap and a chapter switch clear the query cache from an effect
 * after the scope has already changed here, so for a moment the cache can
 * hold the outgoing scope's answers beside the incoming scope's key. A query
 * counts only once a fetch has started on it since this scope began (`fetch`
 * action), so none of those can be written under the new key.
 *
 * **A seed is never written back.** A seed is a manual update, and a
 * timeline's realtime merges are manual updates too, so a timeline is written
 * only once the server has answered it in this scope (a non-manual success);
 * a kept tail is never rewritten with a fresh date before then.
 *
 * **Only timelines on screen are written.** A read-ahead (a prefetch, with no
 * observer) would otherwise push the channel the member actually opened out of
 * the kept ones. One answered before its screen was up (a tapped
 * notification's chat, `lib/chat/tapped-chat.ts`) is written as it shows.
 *
 * **Only the chapter's own conversations are written.** What other chapters
 * wrote isn't kept on this member's phone, and the chapter's channel list,
 * which never names a conversation between chapters, says which are its own. A
 * timeline it doesn't name waits, unwritten, until it does, and a kept one it
 * doesn't name goes.
 *
 * Every write carries the generation it started under, so one still pending
 * when the member signs out is dropped rather than landing after the wipe.
 */
export function useFirstPaintCacheRuntime(): void {
  const queryClient = useQueryClient();
  const { status, userId, chapterId, isChapterResolving } = useAuthSession();
  const scopeUser =
    status === "authenticated" && userId && !isChapterResolving ? userId : null;

  useEffect(() => {
    if (!scopeUser) return;
    const user = scopeUser;
    const chapter = chapterId;
    const generation = firstPaintGeneration();
    const blocksHash = chapter ? hashKey(chatBlockKeys.list(chapter)) : null;
    let cancelled = false;
    let tails: KeptTail[] = [];
    let tailsRead = false;
    /** The chapter's own channels; null until a list of this scope's says. */
    let own: ReadonlySet<string> | null = null;
    const dirtyTails = new Set<string>();
    const droppedTails = new Set<string>();
    let firstDirtyAt = 0;
    let tailTimer: ReturnType<typeof setTimeout> | null = null;
    const fetched = new WeakSet<Query>();
    const answered = new WeakSet<Query>();
    /** Timelines the server answered while no screen showed them. */
    const unshown = new WeakSet<Query>();
    const lastWritten = new Map<string, string>();

    sweepOtherScopes(user, chapter);
    void readFirstPaint(user, chapter).then((kept) => {
      if (cancelled) return;
      own ??= kept.channels && channelIds(kept.channels.data);
      tails = ownTails(kept.tails);
      tailsRead = true;
      seedFirstPaint(queryClient, { ...kept, tails });
      holdBlockFloor(kept.blockFloor);
      // Each channel's last background, for one opened before the list
      // (#8037); written from here on under this scope's generation.
      const backgrounds = hydrateKeptChatBackgrounds(
        user,
        chapter,
        kept.backgrounds,
      );
      // One kept while the disk was read is in memory only: write it now,
      // since keeping the same channel again writes nothing.
      if (backgrounds.length > 0) {
        writeKeptBackgrounds(generation, user, chapter, backgrounds);
      }
      configureKeptChatBackgrounds({
        write: (userId, chapterId, entries) => {
          if (userId !== user || chapterId !== chapter) return;
          writeKeptBackgrounds(generation, user, chapter, entries);
        },
      });
      // A timeline that loaded (or was refused) before the disk answered is
      // written now, in front of the kept ones.
      if (
        dirtyTails.size > 0 ||
        droppedTails.size > 0 ||
        tails.length < kept.tails.length
      ) {
        scheduleTails(true);
      }
    });

    function ownTails(from: KeptTail[]): KeptTail[] {
      return own ? from.filter(({ channelId }) => own?.has(channelId)) : from;
    }

    /** Writes what the chapter's list now names, and drops what it doesn't. */
    function takeOwnChannels(list: unknown): void {
      const named = channelIds(list);
      own = named;
      const waiting = [...dirtyTails].some((id) => named.has(id));
      if (waiting || ownTails(tails).length < tails.length) scheduleTails();
    }

    function writeTails(): void {
      tailTimer = null;
      firstDirtyAt = 0;
      if (cancelled || !tailsRead) return;
      const now = Date.now();
      for (const channelId of droppedTails)
        tails = withoutTail(tails, channelId);
      droppedTails.clear();
      tails = ownTails(tails);
      for (const channelId of dirtyTails) {
        if (!own?.has(channelId)) continue;
        dirtyTails.delete(channelId);
        const cache = queryClient.getQueryData<ChannelCache>(
          chatMessagesKey(channelId),
        );
        const messages = selectMessages(cache);
        const rows = toCacheableRows(messages);
        if (rows.length > 0) {
          tails = withTail(tails, {
            channelId,
            rows,
            actions: toCacheableActions(messages),
            cachedAt: now,
            rowFormat: TAIL_ROW_FORMAT,
          });
        }
      }
      writeKeptTails(generation, user, chapter, tails);
    }

    function scheduleTails(now = false): void {
      if (!tailsRead) return;
      if (tailTimer) clearTimeout(tailTimer);
      const at = Date.now();
      if (firstDirtyAt === 0) firstDirtyAt = at;
      if (now || at - firstDirtyAt >= TAIL_WRITE_TIMING.maxWaitMs) {
        writeTails();
        return;
      }
      tailTimer = setTimeout(writeTails, TAIL_WRITE_TIMING.debounceMs);
    }

    /** Skips an answer identical to the one this scope last wrote. */
    function changed(part: string, data: unknown): boolean {
      const serialized = JSON.stringify(data);
      if (lastWritten.get(part) === serialized) return false;
      lastWritten.set(part, serialized);
      return true;
    }

    function keepTail(channelId: string): void {
      droppedTails.delete(channelId);
      dirtyTails.add(channelId);
      if (own?.has(channelId)) scheduleTails();
    }

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (cancelled) return;
      if (event.type === "observerAdded" && unshown.delete(event.query)) {
        const channelId = chatMessagesChannelId(event.query.queryKey);
        if (channelId) keepTail(channelId);
        return;
      }
      if (event.type !== "updated") return;
      const { query, action } = event;
      if (action.type === "fetch") {
        fetched.add(query);
        return;
      }
      if (!fetched.has(query)) return;
      const channelId = chatMessagesChannelId(query.queryKey);

      if (action.type === "error") {
        if (channelId && refused(action.error)) {
          unshown.delete(query);
          dirtyTails.delete(channelId);
          droppedTails.add(channelId);
          scheduleTails();
        }
        return;
      }
      if (action.type !== "success") return;
      if (!action.manual) answered.add(query);
      const { data, dataUpdatedAt } = query.state;
      if (data === undefined) return;

      if (channelId) {
        // Realtime merges arrive as manual updates and count once the server
        // has answered: the tail is the timeline as the member last saw it.
        if (!answered.has(query)) return;
        if (query.getObserversCount() === 0) unshown.add(query);
        else keepTail(channelId);
        return;
      }
      if (query.queryHash === CHANNELS_HASH) takeOwnChannels(data);
      if (action.manual) return;
      if (query.queryHash === ME_HASH) {
        if (changed("me", data))
          writeKeptMe(generation, user, data, dataUpdatedAt);
      } else if (query.queryHash === CHANNELS_HASH) {
        if (changed("channels", data)) {
          writeKeptChannels(generation, user, chapter, data, dataUpdatedAt);
        }
      } else if (blocksHash && query.queryHash === blocksHash) {
        const ids = (data as { ids?: unknown }).ids;
        if (
          Array.isArray(ids) &&
          ids.every((id) => typeof id === "string") &&
          changed("blocks", ids)
        ) {
          writeKeptBlockFloor(generation, user, chapter, ids as string[]);
        }
      }
    });

    return () => {
      cancelled = true;
      if (tailTimer) clearTimeout(tailTimer);
      unsubscribe();
      holdBlockFloor(null);
      configureKeptChatBackgrounds(null);
    };
  }, [queryClient, scopeUser, chapterId]);
}

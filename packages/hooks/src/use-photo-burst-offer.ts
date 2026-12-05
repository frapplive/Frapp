import { useMemo, useSyncExternalStore } from "react";
import {
  findPhotoBursts,
  type PhotoBurst,
  type PhotoBurstMessage,
} from "@repo/chat-core/photo-burst";
import { useChannelAlbum } from "./use-photo-albums";

/**
 * Which burst of the viewer's own photos gets the album offer (#6462,
 * `spec/behavior/photos.md` § The offer after a burst), the same on web and
 * the phone. What a burst is lives in `@repo/chat-core/photo-burst`; this
 * decides whether one is offered:
 *
 * - only a burst sent since the app was opened, so reading back through old
 *   photos offers nothing;
 * - only the newest one, and never one that was dismissed or acted on. That
 *   is remembered for as long as the app stays open, so leaving the
 *   conversation and coming back doesn't offer it again;
 * - only in a channel the whole chapter can read that can keep an album and
 *   doesn't keep one. The channel's album is read only once a burst exists,
 *   so opening a channel costs no request.
 */

/** When this tab (or the phone's app) loaded this module. */
const OPENED_AT = Date.now();

const retired = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Takes a burst's offer down for good: dismissed, or acted on. */
export function retirePhotoBurstOffer(key: string): void {
  if (retired.has(key)) return;
  retired.add(key);
  version += 1;
  for (const listener of listeners) listener();
}

export function usePhotoBurstOffer({
  channelId,
  messages,
  viewerId,
  enabled,
}: {
  channelId: string;
  /** The conversation's messages, oldest first. */
  messages: readonly PhotoBurstMessage[];
  viewerId: string | null;
  /** False where no album is ever offered: a direct conversation. */
  enabled: boolean;
}): PhotoBurst | null {
  const seen = useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  const burst = useMemo(() => {
    // Read so a retired burst is dropped on the render it retires in.
    void seen;
    if (!enabled) return null;
    const newest = findPhotoBursts(messages, viewerId).at(-1);
    if (!newest || newest.lastAt < OPENED_AT || retired.has(newest.key)) {
      return null;
    }
    return newest;
  }, [enabled, messages, viewerId, seen]);
  const album = useChannelAlbum(channelId, { enabled: burst !== null });
  const offered =
    album.data?.open === true &&
    album.data.can_keep &&
    !album.data.following &&
    // The row kept from another channel while this one's is read.
    album.data.channel_id === channelId;
  return offered ? burst : null;
}

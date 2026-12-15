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

/**
 * Takes a burst's offer down for good: dismissed, or acted on. Remembered
 * by every message of the burst, so it stays down when the burst grows or
 * one of its messages is deleted.
 */
export function retirePhotoBurstOffer(burst: PhotoBurst): void {
  for (const id of burst.messageIds) retired.add(id);
  version += 1;
  for (const listener of listeners) listener();
}

/**
 * The album already made for a burst whose photos haven't joined it yet,
 * by the burst's key (#6462). Kept outside the Make an album dialog, on web
 * and the phone alike, so closing it after a failed add and opening it
 * again adds to that album and never makes a second.
 */
const madeFor = new Map<string, { id: string; title: string }>();

/** The album made for this burst whose add hasn't gone through, if any. */
export function albumMadeForBurst(
  key: string,
): { id: string; title: string } | null {
  return madeFor.get(key) ?? null;
}

/** Remembers the album made for a burst until its photos have joined it. */
export function rememberAlbumForBurst(
  key: string,
  album: { id: string; title: string },
): void {
  madeFor.set(key, album);
}

/** The burst's photos joined its album: nothing left to retry into. */
export function forgetAlbumForBurst(key: string): void {
  madeFor.delete(key);
}

export function usePhotoBurstOffer({
  channelId,
  messages,
  viewerId,
  enabled,
}: {
  channelId: string;
  /**
   * The conversation's messages, oldest first: all of them, a blocked
   * member's held ones too, so one of those still ends a run.
   */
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
    if (
      !newest ||
      // The server's time against this device's clock: one that runs fast
      // misses a burst sent in its first moments, and nothing corrects it.
      newest.lastAt < OPENED_AT ||
      newest.messageIds.some((id) => retired.has(id))
    ) {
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

import { useCallback, useEffect, useRef } from "react";

/** The two scroll calls the jump needs, as a `FlatList` provides them. */
export interface JumpableList {
  scrollToIndex(params: {
    index: number;
    animated?: boolean;
    viewPosition?: number;
    viewOffset?: number;
  }): void;
  scrollToOffset(params: { offset: number; animated?: boolean }): void;
}

/** Where in the list a jump puts its row (`scrollToIndex`'s terms). */
export interface JumpPlacement {
  viewPosition: number;
  viewOffset?: number;
  /** `false` puts the row there at once, with no scroll to watch. */
  animated?: boolean;
}

const MIDDLE: JumpPlacement = { viewPosition: 0.5 };

/**
 * Where the list's own drawn rows put a placed row, as a scroll offset, or
 * `null` when it can't say (the rows up to it not drawn yet), and the jump
 * leaves it to `scrollToIndex`.
 */
export type PlacedOffset = (
  index: number,
  placement: JumpPlacement,
) => number | null;

/** How long the fallback waits for rows near the target to render. */
export const JUMP_RETRY_MS = 100;

/**
 * A reply quote's tap scrolls the s05 thread to its parent (#2775), when the
 * parent is a row in the list.
 *
 * Rows have no fixed height, so a target outside the rendered window fails
 * `scrollToIndex` once. The fallback scrolls near it by the average row height
 * and tries once more. That retry looks the message up again when it fires,
 * in the rows on screen then, rather than reusing the failed index: the rows
 * can change under a pending retry, and `scrollToIndex` throws (it does not
 * fail) on an index past the end of a shorter list, inside a timer where
 * nothing catches it. A channel switch (`resetKey`), which also gives the
 * thread a fresh list, or unmount cancels a pending retry.
 *
 * `placedOffset`, where the list can say, works out the offset itself and
 * scrolls there instead: `scrollToIndex` floors its offset at 0 before it
 * takes `viewOffset` off, so a row near the newest message placed with a
 * negative `viewOffset` lands that far past the newest, and the newest
 * messages sit under the composer (the new timeline's, `placeInSeen`).
 *
 * Kept out of `app/(app)/chat-thread.tsx` so it can be tested.
 */
export function useJumpToMessage<L extends JumpableList>(
  rows: readonly { message: { id: string } }[],
  resetKey: string | null,
  placedOffset?: PlacedOffset,
) {
  const listRef = useRef<L>(null);
  const rowsRef = useRef(rows);
  const placedOffsetRef = useRef(placedOffset);
  useEffect(() => {
    rowsRef.current = rows;
    placedOffsetRef.current = placedOffset;
  }, [rows, placedOffset]);
  const targetRef = useRef<string | null>(null);
  // Where the jump puts the row: the middle by default. The message menu
  // (#5479) brings a row to the bottom (0) or top (1) of an inverted list,
  // offset past what its cell draws under the message.
  const placeRef = useRef<JumpPlacement>(MIDDLE);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelRetry = useCallback(() => {
    if (retryRef.current) clearTimeout(retryRef.current);
    retryRef.current = null;
  }, []);
  useEffect(() => cancelRetry, [resetKey, cancelRetry]);

  const indexOf = (messageId: string) =>
    rowsRef.current.findIndex((row) => row.message.id === messageId);

  // To the row at `index`, placed as the jump asks.
  const scrollTo = (index: number) => {
    const place = placeRef.current;
    const offset = placedOffsetRef.current?.(index, place) ?? null;
    if (offset !== null) {
      listRef.current?.scrollToOffset({
        offset,
        animated: place.animated ?? true,
      });
      return;
    }
    listRef.current?.scrollToIndex({ index, animated: true, ...place });
  };

  const jumpToMessage = useCallback(
    (messageId: string, placement?: JumpPlacement) => {
      const index = indexOf(messageId);
      if (index === -1) return;
      cancelRetry();
      targetRef.current = messageId;
      placeRef.current = placement ?? MIDDLE;
      scrollTo(index);
    },
    [cancelRetry],
  );

  const onScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      const target = targetRef.current;
      // One retry per jump.
      targetRef.current = null;
      if (!target) return;
      listRef.current?.scrollToOffset({
        offset: info.averageItemLength * info.index,
        animated: false,
      });
      retryRef.current = setTimeout(() => {
        retryRef.current = null;
        const index = indexOf(target);
        if (index === -1) return;
        scrollTo(index);
      }, JUMP_RETRY_MS);
    },
    [],
  );

  return { listRef, jumpToMessage, onScrollToIndexFailed };
}

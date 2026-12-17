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
 * How long after a jump the list's drawing can still place its row
 * (`placeAgain`): a jump made as the list first draws (the open's own, on
 * the "New" line) comes before any row has said how tall it is.
 */
export const JUMP_PLACE_AGAIN_MS = 1000;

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
 * Where it can't say yet, the jump goes by `scrollToIndex` and waits a
 * moment for the rows to draw: each time the list draws, `placeAgain`
 * places the row from them, once, unless the member has taken the list
 * (`letGo`) or another jump has started.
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
  // A jump `scrollToIndex` took, still to be placed from the drawn rows.
  const unplacedRef = useRef<{ messageId: string; until: number } | null>(null);

  const cancelRetry = useCallback(() => {
    if (retryRef.current) clearTimeout(retryRef.current);
    retryRef.current = null;
    unplacedRef.current = null;
  }, []);
  useEffect(() => cancelRetry, [resetKey, cancelRetry]);

  const indexOf = (messageId: string) =>
    rowsRef.current.findIndex((row) => row.message.id === messageId);

  // To the row at `index`, placed from the drawn rows where the list can
  // say: true when it could.
  const scrollToPlaced = (index: number) => {
    const place = placeRef.current;
    const offset = placedOffsetRef.current?.(index, place) ?? null;
    if (offset === null) return false;
    listRef.current?.scrollToOffset({
      offset,
      animated: place.animated ?? true,
    });
    return true;
  };

  // To the row at `index`, placed as the jump asks.
  const scrollTo = useCallback((index: number) => {
    unplacedRef.current = null;
    if (scrollToPlaced(index)) return;
    const messageId = rowsRef.current[index]?.message.id;
    if (placedOffsetRef.current && messageId !== undefined) {
      unplacedRef.current = {
        messageId,
        until: Date.now() + JUMP_PLACE_AGAIN_MS,
      };
    }
    listRef.current?.scrollToIndex({
      index,
      animated: true,
      ...placeRef.current,
    });
  }, []);

  const jumpToMessage = useCallback(
    (messageId: string, placement?: JumpPlacement) => {
      const index = indexOf(messageId);
      if (index === -1) return;
      cancelRetry();
      targetRef.current = messageId;
      placeRef.current = placement ?? MIDDLE;
      scrollTo(index);
    },
    [cancelRetry, scrollTo],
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
    [scrollTo],
  );

  /** The list drew: the last jump's row, placed from it if it now can. */
  const placeAgain = useCallback(() => {
    const unplaced = unplacedRef.current;
    if (!unplaced) return;
    if (Date.now() > unplaced.until) {
      unplacedRef.current = null;
      return;
    }
    const index = indexOf(unplaced.messageId);
    if (index === -1) return;
    if (scrollToPlaced(index)) unplacedRef.current = null;
  }, []);

  /** The member took the list: what is still to be placed is left. */
  const letGo = useCallback(() => {
    unplacedRef.current = null;
  }, []);

  return { listRef, jumpToMessage, onScrollToIndexFailed, placeAgain, letGo };
}

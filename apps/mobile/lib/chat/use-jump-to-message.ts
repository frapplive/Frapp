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

/** How long the fallback waits for rows nearer the target to render. */
export const JUMP_RETRY_MS = 100;

/**
 * How many waits in a row may bring the list no nearer the target before the
 * jump gives up, so a list that stops drawing isn't asked forever.
 */
export const JUMP_STALLED_WAITS = 10;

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
 * Rows have no fixed height, so `scrollToIndex` fails on a target past the
 * last row the list has measured. The fallback scrolls toward it by the
 * average row height, which stops at the end of what is drawn, waits for the
 * list to draw on from there and tries again, for as long as each wait brings
 * it nearer: a message a hundred rows back is several of those away, and one
 * retry left the list at the newest message with nothing said (#9330). Each
 * try looks the message up again when it fires, in the rows on screen then,
 * rather than reusing the failed index: the rows can change under a pending
 * retry, and `scrollToIndex` throws (it does not fail) on an index past the
 * end of a shorter list, inside a timer where nothing catches it. A channel switch (`resetKey`), which also gives the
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
  placedOffset: PlacedOffset | undefined,
  /** Each time a jump that has to wait for rows moves on, arriving included. */
  onNearer: () => void,
) {
  const listRef = useRef<L>(null);
  const rowsRef = useRef(rows);
  const placedOffsetRef = useRef(placedOffset);
  const onNearerRef = useRef(onNearer);
  useEffect(() => {
    rowsRef.current = rows;
    placedOffsetRef.current = placedOffset;
    onNearerRef.current = onNearer;
  }, [rows, placedOffset, onNearer]);
  const targetRef = useRef<string | null>(null);
  // Where the jump puts the row: the middle by default. The message menu
  // (#5479) brings a row to the bottom (0) or top (1) of an inverted list,
  // offset past what its cell draws under the message.
  const placeRef = useRef<JumpPlacement>(MIDDLE);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // How far the list had measured when the jump last failed, and how many
  // waits in a row have brought it no further.
  const drawingRef = useRef({ measured: -1, stalled: 0 });
  // A jump `scrollToIndex` took, still to be placed from the drawn rows.
  const unplacedRef = useRef<{ messageId: string; until: number } | null>(null);

  /**
   * The member took the list, sent something or jumps elsewhere: what is
   * still to be placed is left.
   */
  const letGo = useCallback(() => {
    if (retryRef.current) clearTimeout(retryRef.current);
    retryRef.current = null;
    unplacedRef.current = null;
  }, []);
  useEffect(() => letGo, [resetKey, letGo]);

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
      letGo();
      targetRef.current = messageId;
      drawingRef.current = { measured: -1, stalled: 0 };
      placeRef.current = placement ?? MIDDLE;
      scrollTo(index);
    },
    [letGo, scrollTo],
  );

  const onScrollToIndexFailed = useCallback(
    (info: {
      index: number;
      averageItemLength: number;
      highestMeasuredFrameIndex: number;
    }) => {
      const target = targetRef.current;
      if (!target) return;
      const { measured, stalled } = drawingRef.current;
      const nearer = info.highestMeasuredFrameIndex > measured;
      if (!nearer && stalled >= JUMP_STALLED_WAITS) {
        targetRef.current = null;
        return;
      }
      drawingRef.current = {
        measured: Math.max(measured, info.highestMeasuredFrameIndex),
        stalled: nearer ? 0 : stalled + 1,
      };
      listRef.current?.scrollToOffset({
        offset: info.averageItemLength * info.index,
        animated: false,
      });
      retryRef.current = setTimeout(() => {
        retryRef.current = null;
        const index = indexOf(target);
        if (index === -1) return;
        scrollTo(index);
        onNearerRef.current();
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

  return { listRef, jumpToMessage, onScrollToIndexFailed, placeAgain, letGo };
}

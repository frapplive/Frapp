import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** How long a list is still before it counts as at rest, in milliseconds. */
export const LIST_RESTS_AFTER_MS = 1000;

/**
 * Whether the reader is scrolling a list, for what floats over it only then
 * (the day over a chat, #9021).
 *
 * A list also moves by itself: it opens at the first new message, follows
 * the newest one and holds the reader's place as others land. So `moved`,
 * called on each scroll, counts only once the reader has taken hold of the
 * list (`take`, a drag or a wheel) and until it has then been still for a
 * second, which takes in the glide after a drag. `letGo` ends the hold: a
 * finger that stops for longer and moves on still counts.
 *
 * `list` names the list shown: what moved in one conversation is still in
 * the next.
 */
export function useListMoving(list: string | null) {
  const [movedIn, setMovedIn] = useState<{ list: string | null } | null>(null);
  const held = useRef(false);
  const byHand = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restLater = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      byHand.current = held.current;
      setMovedIn(null);
    }, LIST_RESTS_AFTER_MS);
  }, []);
  // A new list starts at rest, and in no one's hand.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      held.current = false;
      byHand.current = false;
      setMovedIn(null);
    },
    [list],
  );
  const hold = useMemo(
    () => ({
      take: () => {
        held.current = true;
        byHand.current = true;
      },
      letGo: () => {
        held.current = false;
        restLater();
      },
      moved: () => {
        if (!byHand.current) return;
        setMovedIn((last) => (last?.list === list ? last : { list }));
        restLater();
      },
    }),
    [list, restLater],
  );
  return { moving: movedIn !== null && movedIn.list === list, ...hold };
}

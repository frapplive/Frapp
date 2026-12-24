import { useCallback, useEffect, useRef, useState } from "react";

/** How long a list is still before it counts as at rest, in milliseconds. */
export const LIST_RESTS_AFTER_MS = 1000;

/**
 * Whether a list is being scrolled, for what floats over it only then (the
 * day over a chat, #9021). Call `moved` on each scroll; `moving` turns off
 * once none has come for a second. `list` names the list shown, so what
 * moved in one conversation is still in the next.
 */
export function useListMoving(list: string | null) {
  const [moved, setMoved] = useState<{ list: string | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onMoved = useCallback(() => {
    setMoved((last) => (last?.list === list ? last : { list }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMoved(null), LIST_RESTS_AFTER_MS);
  }, [list]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return { moving: moved !== null && moved.list === list, moved: onMoved };
}

import { useCallback, useEffect, useRef } from "react";
import { useFocusEffect } from "expo-router";

/**
 * A notification that opens the screen already in front. It isn't opened a
 * second time, over a copy of itself: it goes back to what it first shows,
 * its first tab or list, and what was typed on it stays.
 */
const hearing = new Set<() => void>();

/** Tells the screen in front that it was opened again (`use-push-runtime.ts`). */
export function tellOpenedAgain(): void {
  for (const hear of hearing) hear();
}

/** Calls `goBack` when that happens with this screen in front. */
export function useOpenedAgain(goBack: () => void): void {
  const latest = useRef(goBack);
  useEffect(() => {
    latest.current = goBack;
  }, [goBack]);
  useFocusEffect(
    useCallback(() => {
      const hear = () => latest.current();
      hearing.add(hear);
      return () => void hearing.delete(hear);
    }, []),
  );
}

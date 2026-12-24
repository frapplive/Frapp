"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Whether a page on screen is showing the recorder itself, so the shell's
 * row for it steps aside (`frapp/shell/recording-row.tsx`). Told by the page
 * and not read from the address: an event's address is also its form's and
 * its minutes', which show no recorder.
 */
let shown = 0;
const listeners = new Set<() => void>();

const tell = (by: 1 | -1) => {
  shown += by;
  for (const listener of listeners) listener();
};

/** For what draws the recorder on a page, for as long as it is drawn. */
export function useShowsRecorder(): void {
  useEffect(() => {
    tell(1);
    return () => tell(-1);
  }, []);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useRecorderOnPage = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => shown > 0,
    () => false,
  );

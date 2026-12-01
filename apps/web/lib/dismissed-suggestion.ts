import { useSyncExternalStore } from "react";

/**
 * Whether this browser closed a standing suggestion (the phone's Get the app
 * card, #4002; the Get the desktop app bar, #6423). Per browser, like What's
 * new's marker (`lib/whats-new.ts`): each suggestion is about this device, so
 * closing it on one says nothing about another.
 *
 * `alsoHidden` is a reason, read on each check, to keep it away without the
 * member closing it.
 */
export function createDismissedSuggestion(
  storageKey: string,
  alsoHidden: () => boolean = () => false,
): {
  dismiss: () => void;
  /** True on the server and through hydration, so the suggestion never flashes in. */
  useDismissed: () => boolean;
  /** Test seam: a fresh page load. */
  resetForTests: () => void;
} {
  const listeners = new Set<() => void>();
  /** Set once dismissed in this page, so blocked storage still hides it until reload. */
  let dismissedHere = false;

  const read = (): boolean => {
    if (dismissedHere || alsoHidden()) return true;
    try {
      return window.localStorage.getItem(storageKey) === "1";
    } catch {
      // Storage is blocked: it comes back on the next page load, which is
      // the smaller failure than never offering it.
      return false;
    }
  };
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return {
    dismiss: () => {
      dismissedHere = true;
      try {
        window.localStorage.setItem(storageKey, "1");
      } catch {
        // Hidden for this page load only.
      }
      for (const listener of listeners) listener();
    },
    useDismissed: () => useSyncExternalStore(subscribe, read, () => true),
    resetForTests: () => {
      dismissedHere = false;
      listeners.clear();
    },
  };
}

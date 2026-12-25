/**
 * A module-level store's listeners, for `useSyncExternalStore`: `subscribe`
 * adds one and returns its removal, `changed` tells them all. One home for
 * the device memories that keep a few values outside React (the new look's
 * remembered answer, the accounts settled after signing in).
 */
export function changeListeners(): {
  changed: () => void;
  subscribe: (listener: () => void) => () => void;
} {
  const listeners = new Set<() => void>();
  return {
    changed: () => {
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

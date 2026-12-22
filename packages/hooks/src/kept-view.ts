"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { keptKey, onDropAllKeptDrafts } from "./kept-drafts";
import { useClientScopeIfAny } from "./use-frapp-client";

/**
 * How a member left a page: its view, month, filters, search, what is
 * unfolded and where it was scrolled. Going back to a page, from a form or a
 * record that took its place or from another page, finds it as it was (Paul,
 * 2026-12-22, #8644), the way a phone's tabs and Gmail's or Outlook's rail
 * keep each place.
 *
 * In memory, for the life of the tab or the app, as kept form drafts are
 * (`kept-drafts.ts`): a reload starts fresh, and a sign-out, another account
 * or another chapter drops everything. What a web page keeps in its address
 * (a folder, a record, a sort) is not here; the web shell remembers each
 * place's address (`apps/web/frapp/shell/place-address.ts`).
 */
const kept = new Map<string, unknown>();
const listeners = new Set<() => void>();

function changed(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

onDropAllKeptDrafts(() => {
  kept.clear();
  changed();
});

const nothingKept = () => undefined;

/**
 * `useState` for how a page is being looked at: what it is set to is there
 * again when the page is. `name` says whose it is (`calendar:month`); `null`
 * keeps nothing, for a component a page and a card both draw.
 *
 * `asked` is what an address asks for as the page opens (`?view=tasks`, a
 * day): it wins over what was kept, and is kept from then on.
 *
 * `start` is never kept itself, so a page nobody changed opens on today's
 * month tomorrow. A value can be `null`, never `undefined`.
 */
export function useKeptView<T>(
  name: string | null,
  start: T,
  asked?: T,
): [T, (next: T | ((current: T) => T)) => void] {
  const { userId, chapterId } = useClientScopeIfAny();
  const key = name === null ? null : keptKey(userId, chapterId, `view:${name}`);
  const read = () => (key === null ? undefined : kept.get(key));
  const stored = useSyncExternalStore(subscribe, read, nothingKept) as
    T | undefined;
  // What the address asked for, until it is in the store; and the whole
  // state of a view that keeps nothing.
  const [own, setOwn] = useState<{ value: T } | null>(() =>
    asked === undefined ? null : { value: asked },
  );
  useEffect(() => {
    if (key === null || own === null) return;
    kept.set(key, own.value);
    changed();
  }, [key, own]);

  const value = own ? own.value : stored !== undefined ? stored : start;
  const set = useCallback(
    (next: T | ((current: T) => T)) => {
      const from = (current: T) =>
        typeof next === "function"
          ? (next as (current: T) => T)(current)
          : next;
      if (key === null) {
        setOwn((held) => ({ value: from(held ? held.value : start) }));
        return;
      }
      const current = kept.get(key) as T | undefined;
      kept.set(key, from(current === undefined ? start : current));
      setOwn(null);
      changed();
    },
    [key, start],
  );
  return [value, set];
}

/**
 * Whether a long list shows all of itself. Show all holds for the search and
 * filters it was pressed on (`shown`): a new one starts at the top of its
 * list again, and a refetch keeps the list as long as it was.
 */
export function useKeptShowAll(
  name: string,
  shown: string,
): [boolean, () => void] {
  const [allFor, setAllFor] = useKeptView<string | null>(name, null);
  return [allFor === shown, () => setAllFor(shown)];
}

/**
 * The same store read and written with no render: a scroll position, or an
 * address read at the moment of a press. `useKeptView` of the same name
 * follows a `write`.
 */
export function useKeptMemory(): {
  read: <T>(name: string) => T | undefined;
  write: (name: string, value: unknown) => void;
} {
  const { userId, chapterId } = useClientScopeIfAny();
  return useMemo(() => {
    const keyOf = (name: string) => keptKey(userId, chapterId, `view:${name}`);
    return {
      read: <T>(name: string) => kept.get(keyOf(name)) as T | undefined,
      write: (name: string, value: unknown) => {
        const key = keyOf(name);
        if (Object.is(kept.get(key), value)) return;
        kept.set(key, value);
        changed();
      },
    };
  }, [userId, chapterId]);
}

import { useEffect, useEffectEvent } from "react";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import { type DropAction, dropNotice } from "./drop-notice";
import { keptKey, onDropAllKeptDrafts } from "./kept-drafts";
import { useClientScopeIfAny } from "./use-frapp-client";

/**
 * Files a member picked that aren't up yet, wherever they picked them: Upload,
 * Import a folder, an album's Add photos. Each goes on by itself when its form
 * has gone, and only memory holds it, so the app asks before the page, the
 * chapter or the account goes with them.
 */
const counts = new Set<() => number>();
const listeners = new Set<() => void>();

/** `count` says how many a store holds. Returns what it calls as that moves. */
export function countsPickedFiles(count: () => number): () => void {
  counts.add(count);
  return () => listeners.forEach((listener) => listener());
}

export function pickedFiles(): number {
  let held = 0;
  for (const count of counts) held += count();
  return held;
}

export function followPickedFiles(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** What `action` would drop of them, as a sentence; null when nothing. */
export const pickedDropNotice = (action: DropAction): string | null =>
  dropNotice(pickedFiles(), ["file you picked", "files you picked"], action);

/** What one form's picks and their sending are kept in. */
type PickedStore = {
  /** How many of its files aren't up yet. */
  files: () => number;
  /** Whether the app reloading itself would lose something in it. */
  unsaved: () => boolean;
  follow: (listener: () => void) => () => void;
  /** Lets go of everything in it, and sends nothing more. */
  clear: () => void;
};

/** What is done with the picks of a folder or an album that has gone. */
type GonePicks<S> = {
  /** Whether a store is left as it is for now: it is still sending. */
  waits?: (store: S) => boolean;
  /** Given a store just before it is cleared, to put its picks elsewhere. */
  takeOver?: (store: S, id: string) => void;
};

export type KeptPicks<S> = {
  /** The store for `key`. */
  of: (key: string) => S;
  /** Lets go of every store under `prefix` whose id isn't in `there`. */
  dropGone: (
    prefix: string,
    there: ReadonlySet<string>,
    picks: GonePicks<S>,
  ) => void;
};

/**
 * A store for each key, made as it is first asked for and kept while the app
 * is open, so what was picked and how far it got is there again when the
 * member comes back. All of them go with the chapter or the account, and one
 * for a folder or an album goes with it (`useDropGonePicks`).
 */
export function keptPickedFiles<S extends PickedStore>(
  make: () => S,
): KeptPicks<S> {
  const stores = new Map<string, S>();
  const moved = countsPickedFiles(() =>
    [...stores.values()].reduce((held, store) => held + store.files(), 0),
  );
  countsAsUnsaved(() => [...stores.values()].some((store) => store.unsaved()));
  onDropAllKeptDrafts(() => {
    stores.forEach((store) => store.clear());
    stores.clear();
    moved();
  });
  return {
    of: (key) => {
      const kept = stores.get(key);
      if (kept) return kept;
      const made = make();
      made.follow(moved);
      stores.set(key, made);
      return made;
    },
    dropGone: (prefix, there, { waits, takeOver }) => {
      for (const [key, store] of [...stores]) {
        const id = key.slice(prefix.length);
        if (!key.startsWith(prefix) || id === "" || there.has(id)) continue;
        // Out of the map first: each change below comes back here.
        if (stores.get(key) !== store || waits?.(store)) continue;
        stores.delete(key);
        takeOver?.(store, id);
        store.clear();
      }
    },
  };
}

/**
 * Lets go of what `form` holds for a folder or an album that isn't among
 * `there`, null until that is known: no screen opens for one that has gone,
 * so its picks could be neither sent nor discarded, and would still be asked
 * about as the member leaves. Called by the page that lists them.
 */
export function useDropGonePicks<S>(
  kept: KeptPicks<S>,
  form: string,
  there: readonly string[] | null,
  picks: GonePicks<S> = {},
): void {
  const { userId, chapterId } = useClientScopeIfAny();
  const drop = useEffectEvent(() => {
    if (!there) return;
    const prefix = keptKey(userId, chapterId, `${form}:`);
    kept.dropGone(prefix, new Set(there), picks);
  });
  useEffect(() => drop());
  // One that was still sending is let go of as that ends.
  useEffect(() => followPickedFiles(() => drop()), []);
}

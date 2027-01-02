import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import { type DropAction, dropNotice } from "./drop-notice";
import { onDropAllKeptDrafts } from "./kept-drafts";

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

/**
 * A store for each key, made as it is first asked for and kept while the app
 * is open, so what was picked and how far it got is there again when the
 * member comes back. All of them go with the chapter or the account.
 */
export function keptPickedFiles<S extends PickedStore>(
  make: () => S,
): (key: string) => S {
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
  return (key) => {
    const kept = stores.get(key);
    if (kept) return kept;
    const made = make();
    made.follow(moved);
    stores.set(key, made);
    return made;
  };
}

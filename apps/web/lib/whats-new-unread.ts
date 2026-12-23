/**
 * Whether the account menu's What's new row carries its mark. In a file of its
 * own because the menu is on every page and the notes (`lib/whats-new.ts`
 * names them) are not: they load once a page is up (#8692).
 *
 * Two marks light the row. `pending`: the host has found entries this browser
 * hasn't shown and hasn't opened them yet (something was in the way, or the
 * open delay is running); the host reads it back to know there is something
 * to open. `quiet`: another device already showed them (#4043), so nothing
 * opens and the row stays marked until What's new is opened here, across
 * reloads.
 */

import { useSyncExternalStore } from "react";

export interface WhatsNewPending {
  /** What the host fed the rule, kept for its open-time check. */
  readonly existingInstall: boolean;
}

let pending: WhatsNewPending | null = null;
let quiet = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function setPending(next: WhatsNewPending | null): void {
  if (pending === next) return;
  pending = next;
  notify();
}

export function setQuiet(next: boolean): void {
  if (quiet === next) return;
  quiet = next;
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useWhatsNewPending(): WhatsNewPending | null {
  return useSyncExternalStore(
    subscribe,
    () => pending,
    () => null,
  );
}

export function useWhatsNewUnread(): boolean {
  const isPending = useWhatsNewPending() !== null;
  const isQuiet = useSyncExternalStore(
    subscribe,
    () => quiet,
    () => false,
  );
  return isPending || isQuiet;
}

/**
 * What a member has started that only this page's memory holds, so the app
 * never reloads itself over it (`apps/web/frapp/new-version/`): a form left
 * half filled, photos in the message box, a reply that failed. Each store
 * that keeps such work says so once, beside itself. Work that is on the
 * device already (a channel's draft, the outbox) isn't lost by a reload and
 * doesn't belong here.
 */
const holds = new Set<() => boolean>();

/**
 * `held` answers whether the store holds anything right now. Returns the way
 * to stop asking it, for a store that ends before the app does.
 */
export function countsAsUnsaved(held: () => boolean): () => void {
  holds.add(held);
  return () => void holds.delete(held);
}

export function hasUnsavedWork(): boolean {
  for (const held of holds) if (held()) return true;
  return false;
}

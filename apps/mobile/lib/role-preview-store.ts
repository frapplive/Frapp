import { useSyncExternalStore } from "react";
import type { RolePreview } from "@repo/hooks/role-preview";

/**
 * "View as a role" (#4072, #7552) on the phone: the role an officer is
 * previewing the app as, or `null`, the phone's side of web's
 * `lib/stores/role-preview-store.ts`. Kept in memory only, so a restart is
 * always the officer's own view. What a preview is, whose chapter it
 * belongs to and which writes it refuses are `@repo/hooks/role-preview`'s.
 *
 * `FrappProvider` (`lib/frapp-client.tsx`) reads it, for the active chapter
 * only (`activePreview`), to hand screens the role's permissions and to
 * refuse writes, and ends it when the chapter or the account changes, so
 * the new shell's Viewing as bar (`frapp/shell/role-preview-bar.tsx`) reads
 * it as it stands.
 */
let current: RolePreview | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export const rolePreviewStore = {
  get: (): RolePreview | null => current,
  start(preview: RolePreview) {
    current = preview;
    emit();
  },
  stop() {
    if (current === null) return;
    current = null;
    emit();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** The preview running now, or `null`. */
export function useRolePreview(): RolePreview | null {
  return useSyncExternalStore(
    rolePreviewStore.subscribe,
    rolePreviewStore.get,
    rolePreviewStore.get,
  );
}

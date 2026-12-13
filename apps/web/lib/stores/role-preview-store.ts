import { create } from "zustand";
import { activePreview, type RolePreview } from "@repo/hooks/role-preview";
import { useChapterStore } from "@/lib/stores/chapter-store";

/**
 * "View as a role" (#4072) on web: the role an officer is previewing the
 * app as, or `null`. Kept in memory only, so a reload or a new tab is
 * always the officer's own view, and a preview can never outlive the tab
 * that started it. What a preview is, whose chapter it belongs to and which
 * writes it refuses are `@repo/hooks/role-preview`'s, the phone's too
 * (`apps/mobile/lib/role-preview-store.ts`).
 */
interface RolePreviewState {
  preview: RolePreview | null;
  start: (preview: RolePreview) => void;
  stop: () => void;
}

export const useRolePreviewStore = create<RolePreviewState>()((set) => ({
  preview: null,
  start: (preview) => set({ preview }),
  stop: () => set({ preview: null }),
}));

/** Whether the officer is viewing the active chapter as a role right now. */
export function useIsRolePreviewActive(): boolean {
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  return useRolePreviewStore(
    (s) => activePreview(s.preview, activeChapterId) !== null,
  );
}

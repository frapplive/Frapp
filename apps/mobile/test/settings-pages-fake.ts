import { vi } from "vitest";

/**
 * `@repo/hooks`' Settings lists, with the real rule read from a spec's own
 * permissions (#6456): what decides whether Chat home's title opens the
 * chapter's page (`useHasChapterSettings` in `use-shell-access.ts`). Shared by the specs that draw
 * the shell (`frapp/shell/shell.spec.tsx`, `frapp/shell/chat-tab.spec.tsx`).
 */
export async function settingsPagesHooks(permissions: () => string[]) {
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  return {
    chapterSettingsPages: pages.chapterSettingsPages,
    useSettingsPages: () => {
      const context = {
        permissions: permissions(),
        platform: "phone" as const,
        aiAvailable: true,
        isModuleEnabled: () => true,
      };
      return { pages: pages.settingsPagesFor(context), context, ready: true };
    },
  };
}

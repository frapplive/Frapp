import { vi } from "vitest";

/**
 * `@repo/hooks`' Settings lists, with the real rule read from a spec's own
 * permissions (#6456): what decides whether someone has Chapter settings
 * (`useChapterDoors`). Shared by the specs that draw the shell and the
 * Chapter tab.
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
      const all = pages.settingsPagesFor(context);
      const list = { pages: all, still: all, context };
      // The doors draw from `list`; the live one is empty to tell them apart.
      return { pages: [], context, list, ready: true };
    },
  };
}

"use client";

import { can, isModuleEnabled } from "@repo/validation";
import type { ModuleSettings } from "./module-settings";
import { useCurrentChapter } from "./use-chapters";
import { usePatchOrgConfig, usePendingConfigKeys } from "./use-org-config";
import { useMyPermissions } from "./use-user";

/**
 * A feature page's module switch (3F7, #7449): whether the module is on, as
 * the server's `ChapterGuard` decides it (`isModuleEnabled`), whether the
 * viewer can turn it (`chapter-config:manage`), and the save.
 *
 * It reads the current chapter's `enabled_modules`, which every member can
 * read and the config write updates at once, so the switch never waits on
 * the config read only officers may make. `set` resolves whether it landed;
 * the write rolls itself back on failure, and the caller says so.
 */
export function useFeatureModule(module: ModuleSettings | undefined) {
  const chapter = useCurrentChapter();
  const permissions = useMyPermissions().data?.permissions;
  const patch = usePatchOrgConfig();
  const pendingKeys = usePendingConfigKeys();
  const modules = (
    chapter.data as
      | { enabled_modules?: Record<string, boolean> | null }
      | undefined
  )?.enabled_modules;
  const key = module?.key;
  return {
    ready: chapter.data !== undefined && permissions !== undefined,
    on: key ? isModuleEnabled(modules, key) : true,
    canManage: can("chapter-config:manage", permissions ?? []),
    pending: key ? pendingKeys.has(`enabled_modules.${key}`) : false,
    set: async (on: boolean): Promise<boolean> => {
      if (!key) return false;
      try {
        await patch.mutateAsync({ enabled_modules: { [key]: on } });
        return true;
      } catch {
        return false;
      }
    },
  };
}

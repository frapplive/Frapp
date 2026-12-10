import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { warmSettingsPage, type ConnectionHint } from "./settings-page-reads";
import type { SettingsPagesContext } from "./settings-pages";
import type { SettingsPageId } from "./settings-search";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** The browser's connection hint (`navigator.connection`), where it has one. */
function deviceConnection(): ConnectionHint | null {
  const nav = (globalThis as { navigator?: { connection?: ConnectionHint } })
    .navigator;
  return nav?.connection ?? null;
}

/**
 * Starts Settings pages' reads ahead of a visit (#7605,
 * `SETTINGS_PAGE_READS`), for this viewer (`context`, from
 * `useSettingsPages`) in the active chapter. Web's window calls it when it
 * opens and when a row is pointed at or focused; the phone's lists when they
 * open and when a row is pressed. Does nothing until the grants are known,
 * or on a connection that asks to save data.
 */
export function useWarmSettingsPages(
  context: SettingsPagesContext,
): (ids: readonly SettingsPageId[]) => void {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const { permissions, isModuleEnabled } = context;
  return useCallback(
    (ids) => {
      if (!chapterId || !permissions) return;
      const ctx = { client, chapterId, permissions, isModuleEnabled };
      for (const id of ids) {
        warmSettingsPage(queryClient, ctx, id, deviceConnection());
      }
    },
    [queryClient, client, chapterId, permissions, isModuleEnabled],
  );
}

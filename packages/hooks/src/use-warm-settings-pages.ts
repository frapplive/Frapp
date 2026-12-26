import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { warmSettingsPage } from "./settings-page-reads";
import type { SettingsPagesContext } from "./settings-pages";
import type { SettingsPageId } from "./settings-search";
import { useTenantKind } from "./tenant-kind";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { deviceConnection } from "./warm-reads";

/**
 * Starts Settings pages' reads ahead of a visit (#7605,
 * `SETTINGS_PAGE_READS`), for this viewer (`context`, from
 * `useSettingsPages`) in the active chapter. Web's window calls it when it
 * opens and when a row is pointed at or focused; the phone's lists when they
 * open and when a row is pressed. Does nothing until the grants are known and
 * the space is known to be a chapter or a council (a council has none of the
 * chapter pages), or, in a browser, on a connection that asks to save data.
 */
export function useWarmSettingsPages(
  context: SettingsPagesContext,
): (ids: readonly SettingsPageId[]) => void {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const { permissions, isModuleEnabled, council } = context;
  const known = useTenantKind() !== null;
  return useCallback(
    (ids) => {
      if (!chapterId || !permissions || !known) return;
      const ctx = { client, chapterId, permissions, isModuleEnabled, council };
      for (const id of ids) {
        warmSettingsPage(queryClient, ctx, id, deviceConnection());
      }
    },
    [
      queryClient,
      client,
      chapterId,
      permissions,
      isModuleEnabled,
      council,
      known,
    ],
  );
}

/**
 * How many of a list's first pages start their reads as Settings opens
 * (#7605), beside the page it opens on: the ones a member most often opens
 * next, without asking for all of them. Web's window and the phone's lists
 * both read it here.
 */
const WARM_ON_OPEN = 3;

/**
 * The pages a list warms as it opens on `opened`: that page, then the first
 * `WARM_ON_OPEN` of `list`, each once. Web's window also warms them all when
 * a row of another group is pointed at or focused (#7931), so a move into
 * that group starts them with its own page's reads, not a frame later.
 */
export function settingsPagesToWarm(
  list: readonly SettingsPageId[],
  opened?: SettingsPageId,
): SettingsPageId[] {
  return [
    ...new Set([...(opened ? [opened] : []), ...list.slice(0, WARM_ON_OPEN)]),
  ];
}

/**
 * Starts the reads Settings opens with: `opened` (the page it opens on, on
 * web) and the first `WARM_ON_OPEN` of `list` (`settingsPagesToWarm`). Runs
 * again when either changes, such as when the chapter's modules arrive and a
 * feature page joins the list; a read still fresh, or already on its way,
 * isn't asked again.
 */
export function useWarmSettingsOnOpen(
  warm: (ids: readonly SettingsPageId[]) => void,
  list: readonly SettingsPageId[],
  opened?: SettingsPageId,
): void {
  const key = settingsPagesToWarm(list, opened).join(",");
  useEffect(() => {
    if (key) warm(key.split(",") as SettingsPageId[]);
  }, [key, warm]);
}

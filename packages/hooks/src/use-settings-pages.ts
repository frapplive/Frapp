import { useCallback, useMemo } from "react";
import { isModuleEnabled } from "@repo/validation";
import { aiAvailableFrom, useAiConsent } from "./use-ai";
import { useCurrentChapter } from "./use-chapters";
import { useMyPermissions } from "./use-user";
import {
  settingsPagesFor,
  type SettingsPage,
  type SettingsPagesContext,
} from "./settings-pages";

/**
 * The new Settings' pages this viewer has on this platform (3F, #6456), and
 * what decided them: the one read web's window, the phone's two lists, the
 * chapter's door on both, and Search settings share, so none of them lists
 * a page another leaves out.
 *
 * `ready` is false until both reads that decide the list have answered: the
 * permissions, and whether the server has AI (a failed AI read counts as
 * none). Until then a page isn't called someone else's.
 *
 * `failed` is the permissions read's error once it has given up with nothing
 * cached (#7838): `ready` can't turn true then, so a screen draws the shared
 * error card with `retry` in place of its skeleton. A background refetch that
 * fails over cached permissions stays quiet.
 */
export function useSettingsPages(platform: "web" | "phone"): {
  pages: SettingsPage[];
  context: SettingsPagesContext;
  ready: boolean;
  failed: unknown;
  retry: () => void;
  retrying: boolean;
} {
  const grants = useMyPermissions();
  const granted = grants.data?.permissions;
  const permissions = Array.isArray(granted)
    ? (granted as readonly string[])
    : undefined;
  const consent = useAiConsent();
  const aiAvailable = aiAvailableFrom(consent) === true;
  const aiKnown = consent.data !== undefined || consent.isError;
  const chapter = useCurrentChapter().data as
    | { enabled_modules?: Record<string, boolean> | null; kind?: unknown }
    | undefined;
  const modules = chapter?.enabled_modules;
  const council = chapter?.kind === "council";
  const failed =
    permissions === undefined && grants.isError ? grants.error : undefined;
  const retrying = grants.isFetching;
  const { refetch: refetchGrants } = grants;
  const { refetch: refetchConsent, isError: consentFailed } = consent;
  const retry = useCallback(() => {
    void refetchGrants();
    if (consentFailed) void refetchConsent();
  }, [refetchGrants, refetchConsent, consentFailed]);
  return useMemo(() => {
    const context: SettingsPagesContext = {
      permissions,
      platform,
      aiAvailable,
      council,
      newSettings: true,
      isModuleEnabled: modules
        ? (key) => isModuleEnabled(modules, key)
        : undefined,
    };
    return {
      pages: settingsPagesFor(context),
      context,
      ready: permissions !== undefined && aiKnown,
      failed,
      retry,
      retrying,
    };
  }, [
    permissions,
    platform,
    aiAvailable,
    aiKnown,
    council,
    modules,
    failed,
    retry,
    retrying,
  ]);
}

import { useMemo } from "react";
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
 * The new Settings' pages this viewer has (3F, #6456), and what decided
 * them: the one read web's window, the phone's two lists, the chapter's
 * door on both, and Search settings share, so none of them lists a page
 * another leaves out.
 */
export function useSettingsPages(): {
  pages: SettingsPage[];
  context: SettingsPagesContext;
} {
  const granted = useMyPermissions().data?.permissions;
  const permissions = Array.isArray(granted)
    ? (granted as readonly string[])
    : undefined;
  const aiAvailable = aiAvailableFrom(useAiConsent()) === true;
  const modules = (
    useCurrentChapter().data as
      { enabled_modules?: Record<string, boolean> | null } | undefined
  )?.enabled_modules;
  return useMemo(() => {
    const context: SettingsPagesContext = {
      permissions,
      aiAvailable,
      isModuleEnabled: modules
        ? (key) => isModuleEnabled(modules, key)
        : undefined,
    };
    return { pages: settingsPagesFor(context), context };
  }, [permissions, aiAvailable, modules]);
}

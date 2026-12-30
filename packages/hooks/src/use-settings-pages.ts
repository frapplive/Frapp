import { useCallback, useMemo, useState } from "react";
import { isModuleEnabled } from "@repo/validation";
import { aiAvailableFrom, useAiConsent } from "./use-ai";
import { useCurrentChapter } from "./use-chapters";
import { useFindableOffered } from "./shared-conversations";
import { useIsCouncil } from "./tenant-kind";
import { useKeptShell, useWhileOut } from "./kept-shell";
import { useShellLook } from "./shell-look";
import { useMyPermissions } from "./use-user";
import {
  settingsPagesFor,
  type SettingsPage,
  type SettingsPagesContext,
} from "./settings-pages";

/** The rows both lists start with, before one has a row the other doesn't. */
function untilTheyDiffer(
  pages: SettingsPage[],
  without: readonly SettingsPage[],
): SettingsPage[] {
  const differs = pages.findIndex((page, at) => page !== without[at]);
  return differs === -1 ? pages : pages.slice(0, differs);
}

/**
 * The new Settings' pages this viewer has on this platform (3F, #6456), and
 * what decided them: the one read web's window, the phone's two lists, the
 * chapter's door on both, and Search settings share, so none of them lists
 * a page another leaves out.
 *
 * `ready` is false until both reads that decide the list have answered: the
 * permissions, and the chapter with its modules (one that failed counts as
 * none). Until then a page isn't called someone else's.
 *
 * Whether the server has AI is asked too, but nothing waits for it: its pages
 * are listed until the answer says there is none (#9423). A read that failed
 * leaves them listed, and the page itself says so with Try again.
 *
 * `list` is the same pages for drawing a list of them: while the reads are
 * out, by what this device kept (`useShellLook`, #8691), so the list is there
 * at once and the live answers correct it. A page opens, saves and reads by
 * `context`, which never answers from a kept copy. `list.still` is the part of
 * it to draw: on a device that never heard whether the server has AI, it stops
 * where that answer could add or take a row, so no row moves under a press. The
 * phone draws each area on a screen of its own, so there each stops by itself.
 *
 * `failed` is the permissions read's error once it has given up with nothing
 * cached (#7838): `ready` can't turn true then, so a screen draws the shared
 * error card with `retry` in place of its skeleton. It stays set through the
 * retry, with `retrying` true, so the card's button dims in place: a query
 * with no data clears its error the moment it fetches again. A background
 * refetch that fails over cached permissions stays quiet.
 */
export function useSettingsPages(platform: "web" | "phone"): {
  pages: SettingsPage[];
  context: SettingsPagesContext;
  list: {
    pages: SettingsPage[];
    context: SettingsPagesContext;
    still: SettingsPage[];
  };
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
  const aiAnswer = aiAvailableFrom(consent);
  const aiAvailable = aiAnswer ?? true;
  const keptAi = useWhileOut(consent, useKeptShell()?.ai);
  const drawnAi = aiAnswer ?? keptAi ?? true;
  const drawnAiKnown =
    aiAnswer !== undefined || keptAi !== undefined || consent.isError;
  const chapterQuery = useCurrentChapter();
  const chapter = chapterQuery.data as
    { enabled_modules?: Record<string, boolean> | null } | undefined;
  const modules = chapter?.enabled_modules;
  const chapterKnown = chapter !== undefined || chapterQuery.isError;
  const look = useShellLook().access;
  const drawnBy = look.permissions ?? undefined;
  const drawnModules = look.enabledModules;
  const council = useIsCouncil();
  const findable = useFindableOffered();
  // Fetch status is read only while nothing is cached: a property read
  // subscribes the caller to it, and the shell's callers of this hook needn't
  // re-render on every background refetch.
  const [lastError, setLastError] = useState<unknown>(undefined);
  const waiting = permissions === undefined;
  if (waiting && grants.isError && grants.error !== lastError) {
    setLastError(grants.error);
  }
  const failed =
    waiting && grants.errorUpdateCount > 0
      ? grants.isError
        ? grants.error
        : lastError
      : undefined;
  const retrying = failed !== undefined && grants.isFetching;
  const { refetch: refetchGrants } = grants;
  const { refetch: refetchConsent, isError: consentFailed } = consent;
  const retry = useCallback(() => {
    void refetchGrants();
    if (consentFailed) void refetchConsent();
  }, [refetchGrants, refetchConsent, consentFailed]);
  const decided = useMemo(() => {
    const listing = (
      granted: readonly string[] | undefined,
      enabled: Record<string, boolean> | null | undefined,
      ai: boolean,
    ) => {
      const context: SettingsPagesContext = {
        permissions: granted,
        platform,
        aiAvailable: ai,
        findable,
        council,
        newSettings: true,
        isModuleEnabled: enabled
          ? (key) => isModuleEnabled(enabled, key)
          : undefined,
      };
      return { pages: settingsPagesFor(context), context };
    };
    const live = listing(permissions, modules, aiAvailable);
    const list =
      drawnBy === permissions &&
      drawnModules === modules &&
      drawnAi === aiAvailable
        ? live
        : listing(drawnBy, drawnModules, drawnAi);
    let still = list.pages;
    if (!drawnAiKnown) {
      const without = listing(drawnBy, drawnModules, false).pages;
      still =
        platform === "phone"
          ? (["personal", "chapter"] as const).flatMap((area) => {
              const here = (page: SettingsPage) => page.area === area;
              return untilTheyDiffer(still.filter(here), without.filter(here));
            })
          : untilTheyDiffer(still, without);
    }
    return {
      ...live,
      list: { ...list, still },
      ready: permissions !== undefined && chapterKnown,
    };
  }, [
    permissions,
    drawnBy,
    platform,
    aiAvailable,
    drawnAi,
    drawnAiKnown,
    findable,
    council,
    modules,
    drawnModules,
    chapterKnown,
  ]);
  return { ...decided, failed, retry, retrying };
}

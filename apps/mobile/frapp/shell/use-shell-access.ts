import { useMemo } from "react";
import {
  chapterSettingsPages,
  useCurrentChapter,
  useMyPermissions,
  useSettingsPages,
} from "@repo/hooks";
import {
  isTenantKind,
  shellPlaces,
  type ShellAccess,
  type ShellPlace,
} from "@repo/validation";

/** The open chapter, as far as the shell reads it. */
export type ShellChapter = {
  id?: string;
  name?: string | null;
  logo_url?: string | null;
  branding?: Record<string, unknown> | null;
  enabled_modules?: Record<string, boolean> | null;
  kind?: unknown;
};

/**
 * What the shell knows about the member in the open chapter: the chapter,
 * their permissions, and the places they have, by the one rule both apps
 * read (`shellPlaces` in `@repo/validation`). The gate has already held the
 * app until the permissions answered, so a screen under it reads them warm.
 */
export function useShellAccess(): {
  chapter: ShellChapter | undefined;
  permissions: readonly string[] | undefined;
  access: ShellAccess;
  places: ShellPlace[];
  council: boolean;
} {
  const chapter = useCurrentChapter().data as ShellChapter | undefined;
  const granted = useMyPermissions().data?.permissions;
  const permissions = Array.isArray(granted)
    ? (granted as readonly string[])
    : undefined;
  const enabledModules = chapter?.enabled_modules;
  const kind = isTenantKind(chapter?.kind) ? chapter.kind : undefined;
  return useMemo(() => {
    const access: ShellAccess = { permissions, enabledModules, kind };
    return {
      chapter,
      permissions,
      access,
      places: shellPlaces(access),
      council: kind === "council",
    };
  }, [chapter, permissions, enabledModules, kind]);
}

/**
 * Whether this member has Chapter settings: a Chapter page holding a
 * setting they can change, by the Settings lists' own rule (3F, #6456), as
 * web's chapter button reads it. The chapter's name, the chapter's page's
 * row and a council's Chapters "..." all read this, so none opens a page
 * without the row it promised.
 */
export function useHasChapterSettings(): boolean {
  return chapterSettingsPages(useSettingsPages("phone").pages).length > 0;
}

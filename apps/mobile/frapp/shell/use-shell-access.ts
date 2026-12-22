import { useMemo } from "react";
import { useCurrentChapter, useMyPermissions } from "@repo/hooks";
import type { KeptChapter } from "@repo/hooks/kept-shell";
import { shellLook } from "@repo/hooks/shell-look";
import type { ShellAccess, ShellPlace } from "@repo/validation";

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
  return useMemo(() => {
    const { access, places } = shellLook(
      chapter as KeptChapter | undefined,
      granted,
    );
    return {
      chapter,
      permissions: access.permissions ?? undefined,
      access,
      places,
      council: access.kind === "council",
    };
  }, [chapter, granted]);
}

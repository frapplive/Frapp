"use client";

import { useMemo } from "react";
import { useCurrentChapter, useMyPermissions } from "@repo/hooks";
import type { KeptChapter } from "@repo/hooks/kept-shell";
import { shellLook } from "@repo/hooks/shell-look";
import type { ShellAccess, ShellPlace } from "@repo/validation";

/**
 * What the shell knows about the member in the open chapter: their
 * permissions, the chapter's modules and kind, and the places they have, by
 * the one rule both apps read (`shellPlaces` in `@repo/validation`). The
 * phone's `useShellAccess` is the same read.
 */
export function useShellAccess(): {
  access: ShellAccess;
  places: ReadonlySet<ShellPlace>;
} {
  const chapter = useCurrentChapter().data as KeptChapter | undefined;
  const permissions = useMyPermissions().data?.permissions;
  return useMemo(() => {
    const { access, places } = shellLook(chapter, permissions);
    return { access, places: new Set(places) };
  }, [chapter, permissions]);
}

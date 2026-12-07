"use client";

import { useMemo } from "react";
import { useCurrentChapter, useMyPermissions } from "@repo/hooks";
import {
  isTenantKind,
  shellPlaces,
  type ShellAccess,
  type ShellPlace,
} from "@repo/validation";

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
  const chapter = useCurrentChapter().data as
    { enabled_modules?: Record<string, boolean>; kind?: unknown } | undefined;
  const permissions = useMyPermissions().data?.permissions as
    string[] | undefined;
  const enabledModules = chapter?.enabled_modules;
  const kind = isTenantKind(chapter?.kind) ? chapter.kind : undefined;
  return useMemo(() => {
    const access: ShellAccess = { permissions, enabledModules, kind };
    return { access, places: new Set(shellPlaces(access)) };
  }, [permissions, enabledModules, kind]);
}

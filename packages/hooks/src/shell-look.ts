"use client";

import { useMemo } from "react";
import {
  isRecruitmentModel,
  isTenantKind,
  shellPlaces,
  type ShellAccess,
  type ShellPlace,
} from "@repo/validation";
import { useKeptShell, useWhileOut, type KeptChapter } from "./kept-shell";
import { useCurrentChapter } from "./use-chapters";
import { useMyPermissions } from "./use-user";

/** What the shell draws of a chapter and the member's places in it. */
export interface ShellLook {
  chapter: KeptChapter | undefined;
  access: ShellAccess;
  places: ShellPlace[];
}

/** The look for one chapter and one set of permissions. */
export function shellLook(
  chapter: KeptChapter | undefined,
  permissions: unknown,
): ShellLook {
  const access: ShellAccess = {
    permissions: Array.isArray(permissions)
      ? (permissions as readonly string[])
      : undefined,
    enabledModules: chapter?.enabled_modules,
    kind: isTenantKind(chapter?.kind) ? chapter.kind : undefined,
    recruitmentModel: isRecruitmentModel(chapter?.recruitment_model)
      ? chapter.recruitment_model
      : undefined,
    chatOnly: chapter?.chat_only === true,
  };
  return { chapter, access, places: shellPlaces(access) };
}

/**
 * What the shell draws of the open chapter and the member's places in it:
 * the live answers, or, while they are out, the ones this device kept
 * (`useKeptShell`, #8691). For the rows, the chapter's name and its mark only.
 * What opens, sends or edits reads the apps' own `useShellAccess`, which
 * never answers from a kept copy.
 */
export function useShellLook(): ShellLook {
  const kept = useKeptShell();
  const chapterQuery = useCurrentChapter();
  const permissionsQuery = useMyPermissions();
  const keptChapter = useWhileOut(chapterQuery, kept?.chapter);
  const keptPermissions = useWhileOut(permissionsQuery, kept?.permissions);
  const chapter = (chapterQuery.data as KeptChapter | undefined) ?? keptChapter;
  const permissions: unknown =
    permissionsQuery.data?.permissions ?? keptPermissions;
  return useMemo(() => shellLook(chapter, permissions), [chapter, permissions]);
}

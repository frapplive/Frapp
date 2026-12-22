"use client";

import { useMemo } from "react";
import {
  readChapterAccent,
  type ChapterAccentRoles,
} from "@repo/chapter-theme/accent-vars";
import { useKeptShell, useWhileOut } from "./kept-shell";
import { useCurrentChapter } from "./use-chapters";

/**
 * The active chapter's colour, as the seven roles the new UI paints with, or
 * `null` when the chapter has no whole palette stored (or none is loaded
 * yet, and this device kept none: `useKeptShell`). A caller falls back to its tokens' default, the house gold run
 * through the same engine.
 *
 * The phone's provider reads it (#6446), so the phone parses no
 * `chapters.theme_palette` itself and needs no dependency of its own on the
 * accent engine's package. Web's new shell reads it here too since #6447
 * (`apps/web/frapp/shell/frapp-shell.tsx`), so how a palette is read is
 * decided once for both apps.
 * Either key set a stored palette can hold is read (`readChapterAccent`,
 * #6444).
 *
 * The roles keep their identity while the stored palette does, so a
 * provider that hands them down re-renders its readers only when the
 * colour changes.
 */
export function useChapterAccent(): ChapterAccentRoles | null {
  const chapter = useCurrentChapter();
  const kept = useWhileOut(chapter, useKeptShell()?.chapter);
  const palette = chapter.data
    ? chapter.data.theme_palette
    : kept?.theme_palette;
  return useMemo(() => readChapterAccent(palette), [palette]);
}

export { readChapterAccent };
export type { ChapterAccentRoles };

"use client";

import { useMemo } from "react";
import {
  readChapterAccent,
  type ChapterAccentRoles,
} from "@repo/chapter-theme/accent-vars";
import { useCurrentChapter } from "./use-chapters";

/**
 * The active chapter's colour, as the seven roles the new UI paints with, or
 * `null` when the chapter has no whole palette stored (or none is loaded
 * yet). A caller falls back to its tokens' default, the house gold run
 * through the same engine.
 *
 * The phone's provider reads it (#6446), so the phone parses no
 * `chapters.theme_palette` itself and needs no dependency of its own on the
 * accent engine's package. Web's new shell still reads the palette inline
 * (`apps/web/frapp/shell/frapp-shell.tsx`), in a file the web components
 * and shell briefs (#6445, #6447) are changing; it moves to this hook there,
 * and until it does a change to how the palette is read is made in both.
 * Either key set a stored palette can hold is read (`readChapterAccent`,
 * #6444).
 *
 * The roles keep their identity while the stored palette does, so a
 * provider that hands them down re-renders its readers only when the
 * colour changes.
 */
export function useChapterAccent(): ChapterAccentRoles | null {
  const palette = useCurrentChapter().data?.theme_palette;
  return useMemo(() => readChapterAccent(palette), [palette]);
}

export type { ChapterAccentRoles };

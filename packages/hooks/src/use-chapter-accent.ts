"use client";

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
 * One reader for both new trees (#6446): the phone's provider and web's shell
 * ask the same hook, so neither app parses `chapters.theme_palette` itself,
 * and the phone needs no dependency of its own on the accent engine's
 * package. Either key set a stored palette can hold is read
 * (`readChapterAccent`, #6444).
 */
export function useChapterAccent(): ChapterAccentRoles | null {
  return readChapterAccent(useCurrentChapter().data?.theme_palette);
}

export type { ChapterAccentRoles };

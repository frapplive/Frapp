import { useMemo } from "react";
import {
  CHAPTER_TAB_WORDS,
  hasCouncilChapters,
  hasCouncilRecruitment,
  type ShellAccess,
} from "@repo/validation";
import {
  groupCouncilChapters,
  useCouncilChapters,
  type CouncilChapterRow,
} from "./use-council-chapters";
import { useCurrentChapter } from "./use-chapters";
import { useCouncilRecruitmentCounts } from "./use-council-recruitment";
import { councilIdentity, useCouncil } from "./use-councils";

/** What Chapters' tile says: how many are in, at the council's school. */
export function councilChaptersTile(
  rows: readonly CouncilChapterRow[] | undefined,
  school: string | null,
) {
  const chapters = groupCouncilChapters(rows ?? []).members.map(
    (row) => row.chapter,
  );
  return {
    line:
      chapters.length > 0
        ? CHAPTER_TAB_WORDS.chapters(chapters.length, school)
        : undefined,
    chapters,
    empty: rows !== undefined && chapters.length === 0,
  };
}

/**
 * What a council's own tiles say (#9148), from the read each one's page makes,
 * as a chapter's do (`chapter-tiles.ts`). Its Directory is the same as theirs.
 */
export function useCouncilTiles(access: ShellAccess) {
  const { data: space } = useCurrentChapter();
  const { data: council } = useCouncil(space?.id, {
    enabled: hasCouncilChapters(access),
  });
  const { school } = councilIdentity(council, space ?? undefined);
  const { data: rows } = useCouncilChapters({
    enabled: hasCouncilChapters(access),
  });
  const { data: counts } = useCouncilRecruitmentCounts({
    enabled: hasCouncilRecruitment(access),
  });
  const signedUp = counts?.signed_up ?? 0;
  return {
    chapters: useMemo(() => councilChaptersTile(rows, school), [rows, school]),
    recruitment: {
      line: signedUp > 0 ? CHAPTER_TAB_WORDS.signedUp(signedUp) : undefined,
    },
  };
}

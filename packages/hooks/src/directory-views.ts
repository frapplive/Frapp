import { DIRECTORY_WORDS as WORDS, type DirectoryList } from "./directory-page";
import { drawsRank, rankSpoken, tieWords } from "./standings";
import type { Directory, DirectoryRow } from "./use-directory";

/**
 * What web's Directory page (`apps/web/frapp/directory/directory-page.tsx`)
 * and the phone's screen (`apps/mobile/frapp/directory/directory-screen.tsx`)
 * both work out around `useDirectory`, so the two can't drift: which
 * modules it reads standings for, its lists, and how a row marks a ranking
 * or a give-a-role answer. Each app keeps its drawing.
 */

/** The modules `useDirectory` reads standings for, once they're known. */
export function directoryModulesOn(modules: {
  status: string;
  isEnabled: (key: "points" | "hours") => boolean;
}): { pointsOn: boolean; serviceOn: boolean } {
  const ready = modules.status === "ready";
  return {
    pointsOn: ready && modules.isEnabled("points"),
    serviceOn: ready && modules.isEnabled("hours"),
  };
}

/**
 * The Directory's lists, with their counts: Actives (Members for a
 * council, which has no alumni), Alumni, and Invited for someone who can
 * invite. A council that can't invite has the one list, and no switch.
 */
export function directoryViews(
  dir: Pick<Directory, "council" | "counts" | "can">,
): { value: DirectoryList; label: string; count: number }[] {
  return [
    {
      value: "actives",
      label: dir.council ? WORDS.members : WORDS.actives,
      count: dir.counts.actives,
    },
    ...(dir.council
      ? []
      : [
          {
            value: "alumni" as const,
            label: WORDS.alumni,
            count: dir.counts.alumni,
          },
        ]),
    ...(dir.can.invite
      ? [
          {
            value: "invited" as const,
            label: WORDS.invited,
            count: dir.counts.invited,
          },
        ]
      : []),
  ];
}

/**
 * How a row of a list marks itself: in a ranking, whether it draws its
 * place (a tie draws it once), its place said aloud and the tie's words;
 * in the give-a-role mode, what happened to the member.
 */
export function directoryRowMarks<R>(
  rows: readonly DirectoryRow[],
  index: number,
  ranked: boolean,
  mode?: { resultOf: (memberId: string) => R | null },
) {
  const row = rows[index]!;
  const draws = ranked && drawsRank(row.rank, rows[index - 1]?.rank ?? null);
  return {
    userId: row.member.user_id,
    draws,
    spoken: ranked ? rankSpoken(row.rank, row.tied) : null,
    tie: ranked && draws ? tieWords(row.tied) : null,
    result: mode?.resultOf(row.member.id) ?? null,
  };
}

/** What a search that found nobody looked through. */
export function directoryLookedThrough(
  dir: Pick<Directory, "council" | "counts">,
): string {
  return WORDS.lookedThrough(
    dir.counts.actives,
    dir.council ? null : dir.counts.alumni,
  );
}

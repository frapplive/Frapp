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
 * The Directory's lists, with their counts (Paul, 2026-12-17): Actives
 * under the chapter's name for them ("Brothers"), New members while the
 * chapter has any (or while it is the list open), Alumni, All, and Invited
 * for someone who can invite. A chapter that doesn't tell its lists apart by
 * base role has Actives (Members for a council, which has no alumni),
 * Alumni and Invited. A council that can't invite has the one list, and no
 * switch.
 */
export function directoryViews(
  dir: Pick<
    Directory,
    "council" | "counts" | "can" | "split" | "labels" | "list"
  >,
): { value: DirectoryList; label: string; count: number }[] {
  return [
    {
      value: "actives",
      label: dir.labels.actives,
      count: dir.counts.actives,
    },
    ...(dir.split && (dir.counts.newMembers > 0 || dir.list === "new")
      ? [
          {
            value: "new" as const,
            label: dir.labels.newMembers,
            count: dir.counts.newMembers,
          },
        ]
      : []),
    ...(dir.council
      ? []
      : [
          {
            value: "alumni" as const,
            label: WORDS.alumni,
            count: dir.counts.alumni,
          },
        ]),
    ...(dir.split
      ? [{ value: "all" as const, label: WORDS.all, count: dir.counts.all }]
      : []),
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
 * The search box's words for the list open: "Search 18 brothers", "Search
 * 31 people" on All, "Search 3 alumni".
 */
export function directorySearchWords(
  dir: Pick<Directory, "counts" | "labels" | "list">,
): string {
  switch (dir.list) {
    case "alumni":
      return WORDS.searchAlumni(dir.counts.alumni);
    case "all":
      return WORDS.searchPeople(dir.counts.all);
    case "new":
      return WORDS.searchList(dir.counts.newMembers, dir.labels.newMembers);
    default:
      return WORDS.searchList(dir.counts.actives, dir.labels.actives);
  }
}

/**
 * An empty list's line, by the name its own tab has, so a chapter that calls
 * its Actives role "Sisters" reads "No sisters yet." (#8818).
 */
export function directoryEmptyWords(
  dir: Pick<Directory, "labels" | "list">,
): string {
  switch (dir.list) {
    case "alumni":
      return WORDS.noAlumni;
    case "all":
      return WORDS.noneYet(WORDS.members);
    case "new":
      return WORDS.noNewMembers(dir.labels.newMembers);
    default:
      return WORDS.noneYet(dir.labels.actives);
  }
}

/**
 * How a row of a list marks itself: in a ranking, whether it draws its
 * place (a tie draws it once, so the row above's place is passed in), its
 * place said aloud and the tie's words; in the give-a-role mode, what
 * happened to the member.
 */
export function directoryRowMarks<R>(
  row: DirectoryRow,
  previousRank: number | null,
  ranked: boolean,
  mode?: { resultOf: (memberId: string) => R | null },
) {
  const draws = ranked && drawsRank(row.rank, previousRank);
  return {
    userId: row.member.user_id,
    draws,
    spoken: ranked ? rankSpoken(row.rank, row.tied) : null,
    tie: ranked && draws ? tieWords(row.tied) : null,
    result: mode?.resultOf(row.member.id) ?? null,
  };
}

/**
 * The wide list's column headings (picked 12-17): Name, then Office (Role
 * on All, where a member with no office reads as their base role), the
 * chapter's word for a class, and Graduates (Graduated for alumni).
 */
export function directoryColumnWords(
  dir: Pick<Directory, "list" | "classWord">,
): { name: string; office: string; className: string; year: string } {
  return {
    name: WORDS.columnName,
    office: dir.list === "all" ? WORDS.columnRole : WORDS.columnOffice,
    className: dir.classWord,
    year: dir.list === "alumni" ? WORDS.columnGraduated : WORDS.columnGraduates,
  };
}

/**
 * A two-line row's second line, under the name, with the office at the
 * row's end (12-17): the class and the year they graduate ("Fall 2024 ·
 * Graduates 2027"). An alumnus keeps their line: class year and city.
 */
export function directoryRowFacts(row: DirectoryRow): string | null {
  if (row.member.is_alumni) return row.line;
  const { className, year } = row.columns;
  const parts = [className, year === null ? null : WORDS.graduatesIn(year)];
  const shown = parts.filter((part): part is string => !!part);
  return shown.length > 0 ? shown.join(" · ") : null;
}

/** What a search that found nobody looked through. */
export function directoryLookedThrough(
  dir: Pick<Directory, "council" | "counts">,
): string {
  return WORDS.lookedThrough(
    dir.counts.all,
    dir.council ? null : dir.counts.alumni,
  );
}

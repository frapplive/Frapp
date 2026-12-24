import { CONTROL_WORDS } from "@repo/validation";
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
 * switch. None until the lists are known: a count of 0 would be false, and
 * which lists there are depends on the roles.
 */
export function directoryViews(
  dir: Pick<
    Directory,
    "status" | "council" | "counts" | "can" | "split" | "labels" | "list"
  >,
): {
  value: DirectoryList;
  label: string;
  count: number;
  /** What the list holds, where its name alone doesn't say (All, Invited). */
  detail?: string;
}[] {
  if (dir.status !== "ready") return [];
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
      ? [
          {
            value: "all" as const,
            label: WORDS.all,
            count: dir.counts.all,
            detail: WORDS.allHolds(dir.labels.actives, dir.labels.newMembers),
          },
        ]
      : []),
    ...(dir.can.invite
      ? [
          {
            value: "invited" as const,
            label: WORDS.invited,
            count: dir.counts.invited,
            detail: WORDS.invitedHolds,
          },
        ]
      : []),
  ];
}

/**
 * The search box's words for the list open: "Search 18 brothers", "Search
 * 31 people" on All, "Search 3 alumni". Plain "Search" until it is known how
 * many there are.
 */
export function directorySearchWords(
  dir: Pick<Directory, "status" | "counts" | "labels" | "list">,
): string {
  if (dir.status !== "ready") return CONTROL_WORDS.search;
  switch (dir.list) {
    case "alumni":
      return WORDS.searchAlumni(dir.counts.alumni);
    case "all":
      return WORDS.searchPeople(dir.counts.all);
    // The seeded role is "New Member", and "Search 6 new member" reads wrong.
    case "new":
      return WORDS.searchPeople(dir.counts.newMembers);
    default:
      return WORDS.searchList(dir.counts.actives, dir.labels.actives);
  }
}

/** An empty list's line. New members come and go, so theirs is "right now". */
export function directoryEmptyWords(dir: Pick<Directory, "list">): string {
  switch (dir.list) {
    case "alumni":
      return WORDS.noAlumni;
    case "new":
      return WORDS.emptyNow;
    default:
      return WORDS.emptyYet;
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

/** A wide list's columns after the name; each app gives each its width. */
export type DirectoryColumn = {
  key:
    | "office"
    | "class"
    | "graduates"
    | "graduated"
    | "city"
    | "company"
    | "email";
  label: string;
};

/**
 * The wide list's columns (picked 12-17): Office (Role on All, where a
 * member with no office reads as their base role), the chapter's word for a
 * class, and Graduates. Alumni have their own (#8922): when they graduated,
 * where they live and work, and their email.
 */
export function directoryColumns(
  dir: Pick<Directory, "list" | "classWord">,
  /** A search's two lists each have their own, whichever list is open. */
  alumni = dir.list === "alumni",
): DirectoryColumn[] {
  if (alumni) {
    return [
      { key: "graduated", label: WORDS.columnGraduated },
      { key: "city", label: WORDS.columnCity },
      { key: "company", label: WORDS.columnCompany },
      { key: "email", label: WORDS.columnEmail },
    ];
  }
  return [
    {
      key: "office",
      label: dir.list === "all" ? WORDS.columnRole : WORDS.columnOffice,
    },
    { key: "class", label: dir.classWord },
    { key: "graduates", label: WORDS.columnGraduates },
  ];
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

import type { Database } from './database.types';
import { sharedReadKeys } from './shared-read-keys';

type ChapterPeopleRows =
  Database['public']['Functions']['read_chapter_people']['Returns'];

/** What `read_chapter_people` answers, by the key each part is read under. */
export function chapterPeopleReads(
  rows: ChapterPeopleRows,
  chapterId: string,
): [string, unknown][] {
  return [
    [sharedReadKeys.chapter(chapterId), rows.chapter],
    [sharedReadKeys.roster(chapterId), rows.members],
    [
      sharedReadKeys.displayIdentities(rows.members.map((m) => m.user_id)),
      rows.identities,
    ],
    [sharedReadKeys.chapterRoles(chapterId), rows.roles],
    [sharedReadKeys.chapterTiers(chapterId), rows.tiers],
    [sharedReadKeys.chapterGroups(chapterId), rows.groups],
    [sharedReadKeys.groupMemberships(chapterId), rows.memberships],
  ];
}

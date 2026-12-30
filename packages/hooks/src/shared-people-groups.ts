import { useMemo } from "react";
import {
  BETWEEN_WORDS,
  councilJobPlural,
  type CouncilJob,
} from "@repo/validation";
import {
  filterChannelMembers,
  MEMBER_SEARCH_THRESHOLD,
} from "./channel-members";
import {
  onePerPerson,
  useSharedPeople,
  type SharedPerson,
} from "./conversation-people";
import {
  isGroupRow,
  type CouncilChannel,
  type OutsideGroupChannel,
} from "./shared-conversations";

type SharedPeople = NonNullable<ReturnType<typeof useSharedPeople>["data"]>;

/** Someone in a conversation between chapters, as its members list draws them. */
type SharedMemberRow = Pick<SharedPerson, "user_id" | "name" | "avatar_url"> & {
  chapter: SharedPeople["chapters"][number] | null;
  /** Under their name. */
  line: string | null;
};

type SharedMemberGroup = {
  key: string;
  label: string;
  rows: SharedMemberRow[];
};

const byWord = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base" });

const NOBODY: SharedPeople = { people: [], chapters: [] };

/**
 * Who is in a conversation between chapters now: the council's officers, whose
 * line is their title, then the chapters', whose line is their chapter. In the
 * council's announcements, which hold every job, theirs says the title too.
 */
export function sharedPeopleGroups(
  { people, chapters }: SharedPeople,
  job: CouncilJob | null,
  query = "",
): SharedMemberGroup[] {
  const chapterById = new Map(chapters.map((each) => [each.id, each]));
  const here = filterChannelMembers(
    onePerPerson(people).filter((person) => person.here),
    query,
  );
  // By chapter, so one school's list reads the same in each job's channel.
  const chapterOf = (person: SharedPerson) =>
    chapterById.get(person.chapter_id ?? "")?.name ?? "";
  const rowsOf = (council: boolean): SharedMemberRow[] =>
    here
      .filter((person) => person.council === council)
      .sort(
        (a, b) =>
          (council ? 0 : byWord(chapterOf(a), chapterOf(b))) ||
          byWord(a.name, b.name),
      )
      .map(({ user_id, name, avatar_url, chapter_id, title }) => {
        const chapter = chapterById.get(chapter_id ?? "") ?? null;
        const line = council
          ? [title]
          : [chapter?.name, job === null ? title : null];
        return {
          user_id,
          name,
          avatar_url,
          chapter,
          line: line.filter(Boolean).join(" · ") || null,
        };
      });
  const groups: SharedMemberGroup[] = [
    { key: "council", label: BETWEEN_WORDS.council, rows: rowsOf(true) },
    {
      key: "officers",
      label: job ? councilJobPlural(job) : BETWEEN_WORDS.officers,
      rows: rowsOf(false),
    },
  ];
  return groups.filter((group) => group.rows.length > 0);
}

/** A group's chapters: the member's own first, then the others by name. */
function ownThenByName<Chapter extends { id: string; name: string }>(
  chapters: readonly Chapter[],
  myChapterId: string,
): Chapter[] {
  const own = ({ id }: Chapter) => (id === myChapterId ? 0 : 1);
  return [...chapters].sort(
    (a, b) => own(a) - own(b) || byWord(a.name, b.name),
  );
}

/**
 * Who is in a group between chapters, by the chapter each is there for
 * ({@link ownThenByName}). Its heading says the chapter,
 * so a line is only what someone does there.
 */
export function groupPeopleByChapter(
  { people, chapters }: SharedPeople,
  myChapterId: string,
  query = "",
): SharedMemberGroup[] {
  const here = filterChannelMembers(
    onePerPerson(people).filter((person) => person.here),
    query,
  ).sort((a, b) => byWord(a.name, b.name));
  return ownThenByName(chapters, myChapterId)
    .map((chapter) => ({
      key: chapter.id,
      label: chapter.name,
      rows: here
        .filter((person) => person.chapter_id === chapter.id)
        .map(({ user_id, name, avatar_url, title }) => ({
          user_id,
          name,
          avatar_url,
          chapter,
          line: title,
        })),
    }))
    .filter((group) => group.rows.length > 0);
}

/**
 * How many rows stand under each heading, as the conversation's own row says
 * before its people are read, so none moves as they come.
 */
export function rowsHeld(
  channel: CouncilChannel | OutsideGroupChannel,
): number[] {
  const held = isGroupRow(channel)
    ? ownThenByName(channel.chapters, channel.my_chapter_id).map(
        ({ id }) =>
          channel.people.filter((person) => person.chapter_id === id).length +
          // The member is in it for their own, and not in its people.
          (id === channel.my_chapter_id ? 1 : 0),
      )
    : [channel.council_officers, channel.officers];
  return held.filter((rows) => rows > 0);
}

/** `useChannelMemberGroups`, for a conversation between chapters. */
export function useSharedMemberGroups(
  channel: CouncilChannel | OutsideGroupChannel,
  query: string,
) {
  const people = useSharedPeople(channel.id);
  const data = people.data ?? NOBODY;
  const count = useMemo(
    () => onePerPerson(data.people).filter((person) => person.here).length,
    [data],
  );
  const groups = useMemo(
    () =>
      isGroupRow(channel)
        ? groupPeopleByChapter(data, channel.my_chapter_id, query)
        : sharedPeopleGroups(data, channel.job, query),
    [data, channel, query],
  );
  const held = useMemo(() => rowsHeld(channel), [channel]);
  const said = held.reduce((all, rows) => all + rows, 0);
  return {
    people,
    count,
    groups,
    /** How many rows to hold under each heading until they are read. */
    held,
    // Its row already says how many are in it, so the search holds its place.
    searchable: (people.data ? count : said) > MEMBER_SEARCH_THRESHOLD,
  };
}

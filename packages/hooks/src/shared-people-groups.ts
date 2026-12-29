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
import type { SharedConversation } from "./shared-conversations-cache";

type SharedPeople = NonNullable<ReturnType<typeof useSharedPeople>["data"]>;

/** Someone in a conversation between chapters, as its members list draws them. */
export type SharedMemberRow = Pick<
  SharedPerson,
  "user_id" | "name" | "avatar_url"
> & {
  chapter: SharedPeople["chapters"][number] | null;
  /** Under their name. */
  line: string | null;
};

type SharedMemberGroup = {
  key: "council" | "officers";
  label: string;
  rows: SharedMemberRow[];
};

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
  ).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  const rowsOf = (council: boolean): SharedMemberRow[] =>
    here
      .filter((person) => person.council === council)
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

/** `useChannelMemberGroups`, for a conversation between chapters. */
export function useSharedMemberGroups(
  channel: Pick<
    SharedConversation,
    "id" | "job" | "officers" | "council_officers"
  >,
  query: string,
) {
  const people = useSharedPeople(channel.id);
  const data = people.data ?? NOBODY;
  const count = useMemo(
    () => onePerPerson(data.people).filter((person) => person.here).length,
    [data],
  );
  const groups = useMemo(
    () => sharedPeopleGroups(data, channel.job, query),
    [data, channel.job, query],
  );
  return {
    people,
    count,
    groups,
    // Its row already says how many are in it, so the search holds its place.
    searchable:
      (people.data ? count : channel.officers + channel.council_officers) >
      MEMBER_SEARCH_THRESHOLD,
  };
}

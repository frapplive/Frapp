"use client";

import { useMemo } from "react";
import { statusOf } from "@repo/api-sdk";
import {
  BETWEEN_WORDS as WORDS,
  joinNames,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import { useConversationPeople } from "./conversation-people";
import { dmSearchNoMatches } from "./dm-search";
import { optionMatchesSearch } from "./fuzzy-match";
import { nameCardLine } from "./name-card";
import {
  outsidePersonKey,
  useOtherChapter,
  useOtherChapters,
  useOutsidePeople,
  useOutsidePerson,
  type OtherChapters,
  type OutsidePerson,
  type OutsidePersonCard,
  type OutsidePersonOf,
  type OutsideTenant,
} from "./other-chapters";
import { useSharedConversations } from "./shared-conversations";
import { useIsCouncil } from "./tenant-kind";

/**
 * What the screens that find someone at another chapter say, worked out once
 * for web and the phone: the row in New message, the list of chapters, one
 * chapter's page, and a person's card.
 */

/**
 * Whether the member can write to other chapters: `unchecked` when they could
 * but for Frapp's check of their chapter. It rides on a list both apps read
 * already, so nothing it decides comes in late.
 */
export function useFinderState(): "none" | "unchecked" | "open" {
  return useSharedConversations().data?.finder ?? "none";
}

/** The page's name, and its row's: a council's chapters are no one else's. */
const titleFor = (isCouncil: boolean) =>
  isCouncil ? WORDS.chapters : WORDS.otherChapters;

/** The row in New message that opens the other chapters. */
export type OtherChaptersRow = {
  title: string;
  /** The school's name, or for a council how many chapters. */
  line: string | null;
  /** Whose marks stand before it. */
  chapters: OtherChapters["chapters"];
  /** Not read yet: hold its place. */
  coming: boolean;
};

const NONE: OtherChapters["chapters"] = [];

/** `null` for whoever has no row: they can't write to another chapter. */
export function useOtherChaptersRow(): OtherChaptersRow | null {
  const finder = useFinderState();
  const isCouncil = useIsCouncil();
  const { data, isPending } = useOtherChapters({ enabled: finder === "open" });
  if (finder === "none") return null;
  const chapters = data?.chapters ?? NONE;
  return {
    title: titleFor(isCouncil),
    line: rowLine(chapters, isCouncil),
    chapters,
    coming: finder === "open" && isPending,
  };
}

function rowLine(
  chapters: OtherChapters["chapters"],
  isCouncil: boolean,
): string | null {
  if (isCouncil) {
    const count = chapters.filter(({ kind }) => kind === "chapter").length;
    return count > 0 ? WORDS.chapterCount(count) : null;
  }
  const schools = [...new Set(chapters.map(({ school }) => school.name))];
  return schools.length > 0 ? joinNames(schools) : null;
}

/** What failed and how to ask again, for an `ErrorCard`. */
type Failed = {
  title: string;
  error: unknown;
  retry: () => void;
  retrying: boolean;
};

/** Someone's row in a list: who they are, and under it what they do. */
export type OutsidePersonRow = {
  key: string;
  person: OutsidePerson;
  line: string;
};

/** People found by name, who each say their chapter. */
export const outsideRows = (
  people: readonly OutsidePerson[],
): OutsidePersonRow[] =>
  people.map((person) => ({
    key: outsidePersonKey(person),
    person,
    line: WORDS.personLine(person.title, person.chapter.name),
  }));

/**
 * The list of other chapters, and what a name typed over it finds: chapters
 * from the list itself, people from the API.
 */
export function useOtherChaptersList(query: string): {
  title: string;
  loading: boolean;
  failed: Failed | null;
  /** The one line in place of the list: not checked, nobody there, no match. */
  empty: string | null;
  /** Whether there is a list to search. */
  searchable: boolean;
  chapters: OtherChapters["chapters"];
  people: OutsidePersonRow[];
  /** People are being looked for, and none are shown yet. */
  peopleComing: boolean;
  /** People couldn't be looked for; the chapters found still stand. */
  peopleFailed: Failed | null;
} {
  const finder = useFinderState();
  const isCouncil = useIsCouncil();
  const list = useOtherChapters();
  const state = list.data?.state ?? finder;
  const all = list.data?.chapters ?? NONE;
  const searchable = state === "open" && all.length > 0;
  const found = useOutsidePeople(query, { enabled: searchable });
  const typed = query.trim();
  const chapters = useMemo(
    () =>
      typed
        ? all.filter(({ name, mark_text: letters }) =>
            optionMatchesSearch(
              { label: name, detail: letters ?? undefined },
              typed,
            ),
          )
        : all,
    [all, typed],
  );
  const people = useMemo(() => outsideRows(found.people), [found.people]);
  const answered = list.data !== undefined;
  const nothing = chapters.length === 0 && people.length === 0;
  return {
    title: titleFor(isCouncil),
    loading: !answered && !list.isError,
    failed:
      !answered && list.isError
        ? {
            title: WORDS.chaptersFailed,
            error: list.error,
            retry: () => void list.refetch(),
            retrying: list.isFetching,
          }
        : null,
    empty: !answered
      ? null
      : state === "unchecked"
        ? WORDS.unchecked
        : !searchable
          ? WORDS.noChapters
          : nothing && typed && !found.coming && !found.failed
            ? dmSearchNoMatches(typed, true)
            : null,
    searchable,
    chapters,
    people,
    peopleComing: found.coming && people.length === 0,
    peopleFailed: found.failed
      ? {
          title: WORDS.peopleFailed,
          error: found.error,
          retry: found.retry,
          retrying: found.retrying,
        }
      : null,
  };
}

/** One other chapter's page: its plate, then its officers. */
export function useOtherChapterPage(chapterId: string | null): {
  loading: boolean;
  failed: Failed | null;
  empty: string | null;
  chapter: OutsideTenant | null;
  school: string | null;
  /** The rows say what each does, and leave the chapter to the page. */
  sections: { title: string; people: OutsidePersonRow[] }[];
} {
  const read = useOtherChapter(chapterId);
  const { data } = read;
  const gone = !data && statusOf(read.error) === 404;
  const sections = useMemo(
    () =>
      [
        { title: WORDS.execBoard, people: data?.exec ?? [] },
        { title: WORDS.officers, people: data?.officers ?? [] },
      ]
        .filter(({ people }) => people.length > 0)
        .map(({ title, people }) => ({
          title,
          people: people.map((person) => ({
            key: outsidePersonKey(person),
            person,
            line: person.title ?? "",
          })),
        })),
    [data],
  );
  return {
    loading: !data && !read.isError && chapterId !== null,
    failed:
      !data && read.isError && !gone
        ? {
            title: WORDS.chapterFailed,
            error: read.error,
            retry: () => void read.refetch(),
            retrying: read.isFetching,
          }
        : null,
    empty:
      gone || chapterId === null || (data && sections.length === 0)
        ? WORDS.noPeople
        : null,
    chapter: data?.chapter ?? null,
    school: data?.school.name ?? null,
    sections,
  };
}

/**
 * Someone at another chapter, as their card shows them. Report and Block act on
 * a conversation, so both wait for one. Message is left off for someone they
 * blocked, and for whoever they are reading already (`openIn`, or the
 * conversation around the card).
 */
export function useOutsideCard(
  of: OutsidePersonOf | null,
  { openIn }: { openIn?: string | null } = {},
): {
  loading: boolean;
  failed: Failed | null;
  empty: string | null;
  card: OutsidePersonCard | null;
  /** "Class of 2027". */
  line: string | null;
  can: { message: boolean; report: boolean; block: boolean; unblock: boolean };
} {
  const read = useOutsidePerson(of);
  const around = useConversationPeople()?.channelId ?? openIn ?? null;
  const card = read.data ?? null;
  const gone = !card && statusOf(read.error) === 404;
  const has = card?.channel_id != null;
  return {
    loading: !card && !read.isError && of !== null,
    failed:
      !card && read.isError && !gone
        ? {
            title: WORDS.personFailed,
            error: read.error,
            retry: () => void read.refetch(),
            retrying: read.isFetching,
          }
        : null,
    empty: gone || of === null ? SHARED_NOT_FOUND_REFUSAL : null,
    card,
    line: card && nameCardLine({ year: card.class_year }),
    can: {
      message:
        card !== null && !card.blocked && (!has || card.channel_id !== around),
      report: has,
      block: has && !card!.blocked,
      unblock: card?.blocked ?? false,
    },
  };
}

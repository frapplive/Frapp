"use client";

import { useMemo } from "react";
import { statusOf } from "@repo/api-sdk";
import {
  blockActionLabel,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import {
  BETWEEN_WORDS as WORDS,
  joinNames,
  MAX_SHARED_GROUP_PEOPLE,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import {
  onePerPerson,
  useConversationPeople,
  useSharedPeople,
} from "./conversation-people";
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
import { useAllChannels, useSharedConversations } from "./shared-conversations";
import {
  groupsIn,
  reachNow,
  requestsIn,
  type MetIn,
} from "./shared-conversations-cache";
import { useIsCouncil } from "./tenant-kind";
import { useBlockedUserIds } from "./use-chat-safety";
import { useViewerUserId } from "./use-user";

/**
 * What the screens that find someone at another chapter say, worked out once
 * for web and the phone: the row in New message, the list of chapters, one
 * chapter's page, and a person's card.
 */

/**
 * Whether the member has the row and the other chapters behind it, which are an
 * officer's: `unchecked` when they would but for Frapp's check of their chapter.
 * It rides on a list both apps read already, and is `coming` while that is out
 * for the first time. Who searches by name alone is `useFindsPeople`.
 */
export function useFinderState(): "coming" | "none" | "unchecked" | "open" {
  const { coming } = useAllChannels();
  const finder = useSharedConversations().data?.finder;
  return finder ?? (coming ? "coming" : "none");
}

/**
 * Whether a name finds people at other chapters: an officer's does, and that of
 * a member who can be found. An API from before those members answers only for
 * officers.
 */
export function useFindsPeople(): boolean {
  const list = useSharedConversations().data;
  return list?.finds_people ?? list?.finder === "open";
}

/** The page's name, and its row's: a council's chapters are no one else's. */
export const otherChaptersTitle = (isCouncil: boolean) =>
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

/** `null` for whoever has no row: they aren't shown which chapters are here. */
export function useOtherChaptersRow(): OtherChaptersRow | null {
  const finder = useFinderState();
  const isCouncil = useIsCouncil();
  const { data, isPending } = useOtherChapters({ enabled: finder === "open" });
  if (finder === "none" || finder === "coming") return null;
  const chapters = data?.chapters ?? NONE;
  return {
    title: otherChaptersTitle(isCouncil),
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
export type Failed = {
  title: string;
  error: unknown;
  retry: () => void;
  retrying: boolean;
};

/** People at other chapters couldn't be looked for. */
export const peopleFailure = ({
  failed,
  error,
  retry,
  retrying,
}: Pick<
  ReturnType<typeof useOutsidePeople>,
  "failed" | "error" | "retry" | "retrying"
>): Failed | null =>
  failed ? { title: WORDS.peopleFailed, error, retry, retrying } : null;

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
  const isCouncil = useIsCouncil();
  const list = useOtherChapters();
  const state = list.data?.state;
  const all = list.data?.chapters ?? NONE;
  const searchable = state === "open" && all.length > 0;
  const found = useOutsidePeople(query, { enabled: searchable });
  const typed = query.trim();
  const chapters = useMemo(() => {
    if (!typed) return all;
    const matching = all.filter(({ name, mark_text: letters }) =>
      optionMatchesSearch({ label: name, detail: letters ?? undefined }, typed),
    );
    // One letter looks for no people, so it can't say that nobody matches.
    return matching.length > 0 || found.asked ? matching : all;
  }, [all, typed, found.asked]);
  const people = useMemo(() => outsideRows(found.people), [found.people]);
  const answered = list.data !== undefined;
  const nothing = chapters.length === 0 && people.length === 0;
  return {
    title: otherChaptersTitle(isCouncil),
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
          ? state === "none"
            ? WORDS.noPeople
            : WORDS.noChapters
          : nothing && typed && !found.coming && !found.failed
            ? dmSearchNoMatches(typed, "everywhere")
            : null,
    searchable,
    chapters,
    people,
    peopleComing: found.coming && people.length === 0,
    peopleFailed: peopleFailure(found),
  };
}

/** An exec board one message can go to: every one of them, or nobody. */
function messageAll(
  exec: readonly OutsidePerson[] | undefined,
  viewerId: string | null,
): OutsidePerson[] | null {
  if (!exec || exec.length < 2 || exec.length >= MAX_SHARED_GROUP_PEOPLE) {
    return null;
  }
  return exec.every((each) => each.can_group && each.user_id !== viewerId)
    ? [...exec]
    : null;
}

/** One other chapter's page: its plate, then who can be written to. */
export function useOtherChapterPage(chapterId: string | null): {
  loading: boolean;
  failed: Failed | null;
  empty: string | null;
  chapter: OutsideTenant | null;
  school: string | null;
  /** The rows say what each does, and leave the chapter to the page. */
  sections: {
    title: string;
    people: OutsidePersonRow[];
    /** Whom Message all writes to, on the exec board alone; `null` for none. */
    all: OutsidePerson[] | null;
  }[];
} {
  const read = useOtherChapter(chapterId);
  // Whoever was read before can't be written to anymore.
  const gone = statusOf(read.error) === 404;
  const data = gone ? undefined : read.data;
  const viewerId = useViewerUserId();
  const sections = useMemo(
    () =>
      [
        {
          title: WORDS.execBoard,
          people: data?.exec ?? [],
          all: messageAll(data?.exec, viewerId),
        },
        { title: WORDS.officers, people: data?.officers ?? [], all: null },
        { title: WORDS.members, people: data?.members ?? [], all: null },
      ]
        .filter(({ people }) => people.length > 0)
        .map(({ title, people, all }) => ({
          title,
          all,
          people: people.map((person) => ({
            key: outsidePersonKey(person),
            person,
            line: person.title ?? "",
          })),
        })),
    [data, viewerId],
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

/** What a card's ⋯ asks about, and its row there. */
export type OutsideAction = {
  ask: "report" | "block" | "unblock";
  label: string;
  /** What the press is called when it is counted: the label names someone. */
  track: string;
  icon: "report" | "block";
  danger: boolean;
  /** Where they were met, which a report or a block names. */
  of: MetIn | null;
};

export const reportAction = (of: MetIn): OutsideAction => ({
  ask: "report",
  label: WORDS.report,
  track: WORDS.report,
  icon: "report",
  danger: true,
  of,
});

export const blockAction = (name: string, of: MetIn): OutsideAction => ({
  ask: "block",
  label: blockActionLabel(name),
  track: "Block",
  icon: "block",
  danger: true,
  of,
});

/**
 * What a list that opens someone's card already says of them, which their card
 * says where the server has none for this reader: a council reads the officers
 * of a chapter it can't chat with.
 */
export type KnownOutsidePerson = Pick<OutsidePersonCard, "name" | "title"> & {
  chapter: Omit<OutsidePersonCard["chapter"], "kind">;
  /** Their address, or why there is none. */
  email: string;
  /** Whether `email` is an address. */
  shared: boolean;
};

/**
 * Someone at another chapter, as their card shows them. Report and Block act on
 * what they wrote, so both wait for a conversation with them or a request from
 * them; someone who was only sent one has neither. In a group with them Block
 * needs no words of theirs. Message is left off for
 * someone they blocked, for whoever they are reading already (`openIn`,
 * `openInRequest` or the conversation around the card), and where there is
 * nothing it could open.
 *
 * Someone in a council's channel whom the viewer can't write to has no card on
 * the server. Theirs says what the channel already does: who they are, their
 * chapter and their job there. So does one opened from a list that `known` them,
 * with the address the list gives.
 */
export function useOutsideCard(
  of: OutsidePersonOf | null,
  {
    openIn,
    openInRequest,
    known,
  }: {
    openIn?: string | null;
    /** The request the card was opened from. */
    openInRequest?: string | null;
    known?: KnownOutsidePerson;
  } = {},
): {
  loading: boolean;
  failed: Failed | null;
  empty: string | null;
  card: OutsidePersonCard | null;
  /** The list's address for them, where the card is the list's. */
  email: Pick<KnownOutsidePerson, "email" | "shared"> | null;
  /** "Class of 2027". */
  line: string | null;
  canMessage: boolean;
  /** The rows of its ⋯, none for no ⋯. */
  actions: OutsideAction[];
} {
  const read = useOutsidePerson(of);
  const around = useConversationPeople()?.channelId ?? openIn ?? null;
  const gone = statusOf(read.error) === 404;
  const found = gone ? undefined : read.data;
  const seat = useSeatCard(gone ? of : null, around, known);
  const card = found ?? seat.card;
  const list = useSharedConversations().data;
  const channelId = card?.channel_id ?? null;
  const conversation = list?.direct?.find(({ id }) => id === channelId);
  const request =
    card &&
    requestsIn(list).received.find(
      ({ person, chapter }) =>
        person.user_id === card.user_id && chapter.id === card.chapter.id,
    );
  const theirRequest = request ? { requestId: request.id } : null;
  const now = card && reachNow(card, list);
  const readingIt =
    now?.to === "conversation"
      ? now.channelId === around
      : now?.to === "request" && now.requestId === openInRequest;
  const actions: OutsideAction[] = [];
  const reportable =
    conversation?.can_report === true
      ? { channelId: conversation.id }
      : theirRequest;
  if (reportable) {
    actions.push(reportAction(reportable));
  }
  // Their request first, since a block answers it too.
  const group = groupsIn(list).find(
    ({ id, people }) =>
      id === around &&
      people.some(
        (person) =>
          person.user_id === card?.user_id &&
          person.chapter_id === card.chapter.id,
      ),
  );
  const metIn = channelId ?? group?.id;
  const blockable = theirRequest ?? (metIn ? { channelId: metIn } : null);
  if (card && blockable && !card.blocked) {
    actions.push(blockAction(card.name, blockable));
  }
  if (card?.blocked) {
    actions.push({
      ask: "unblock",
      label: unblockActionLabel(card.name),
      track: "Unblock",
      icon: "block",
      danger: false,
      of: null,
    });
  }
  return {
    loading: !card && of !== null && (gone ? seat.coming : !read.isError),
    failed:
      !card && read.isError && !gone
        ? {
            title: WORDS.personFailed,
            error: read.error,
            retry: () => void read.refetch(),
            retrying: read.isFetching,
          }
        : null,
    empty:
      of === null || (gone && !card && !seat.coming)
        ? SHARED_NOT_FOUND_REFUSAL
        : null,
    card,
    email: gone && known ? known : null,
    line: card && nameCardLine({ year: card.class_year }),
    canMessage:
      found !== undefined &&
      !found.blocked &&
      !readingIt &&
      now?.to !== "asked" &&
      now?.to !== "nobody",
    actions,
  };
}

/**
 * Someone as the conversation around their card, or the list it was opened
 * from, shows them, or nobody.
 */
function useSeatCard(
  of: OutsidePersonOf | null,
  channelId: string | null,
  known: KnownOutsidePerson | undefined,
): { card: OutsidePersonCard | null; coming: boolean } {
  const inside = of !== null && channelId !== null;
  const read = useSharedPeople(inside ? channelId : null);
  // A conversation between chapters has read everyone the viewer blocked
  // already; elsewhere the chapter's own list is the one that is read.
  const { ids } = useBlockedUserIds(channelId ? "between" : "chapter");
  const people = read.data && onePerPerson(read.data.people);
  const person = people?.find(
    ({ user_id: userId, here }) => here && userId === of?.userId,
  );
  const chapter = read.data?.chapters.find(({ id }) => id === of?.chapterId);
  const said: Pick<
    OutsidePersonCard,
    "name" | "avatar_url" | "title" | "chapter"
  > | null =
    inside && person && chapter && person.chapter_id === chapter.id
      ? {
          name: person.name,
          avatar_url: person.avatar_url,
          title: person.title,
          chapter: { ...chapter, kind: person.council ? "council" : "chapter" },
        }
      : known
        ? {
            name: known.name,
            avatar_url: null,
            title: known.title,
            chapter: { ...known.chapter, kind: "chapter" },
          }
        : null;
  return {
    card:
      of && said
        ? {
            ...said,
            user_id: of.userId,
            class_year: null,
            bio: null,
            channel_id: null,
            reach: "none",
            can_group: false,
            blocked: ids.has(of.userId),
          }
        : null,
    coming: inside && read.isPending,
  };
}

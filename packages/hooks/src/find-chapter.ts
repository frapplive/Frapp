"use client";

/**
 * Find your chapter's own rules (#8311), the same on web and the phone:
 * what is waiting for the account, what the page shows before and while a
 * search is typed, what the directory's answer reads as, and what Add your
 * chapter keeps. The two screens (each app's `frapp/onboarding/find/`) draw
 * what these say; neither decides it again.
 *
 * A subpath export (`@repo/hooks/find-chapter`), like `./founding`, so a
 * screen and its spec read the same rules.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { ArchetypeKey } from "@repo/org-archetypes";
import {
  FIND_CHAPTER_WORDS,
  type StartFindWay,
  type StartFunnelStep,
  type StartWay,
} from "@repo/validation";
import { CHAPTER_TYPE_OPTIONS } from "./chapter-profile-model";
import {
  choiceByHand,
  foundingChoiceIsComplete,
  organizationFromSearch,
  type FoundingChoice,
} from "./founding";
import { isApplePrivateRelay } from "./sign-in";
import {
  DIRECTORY_MIN_QUERY_LENGTH,
  type ChapterDirectoryResult,
} from "./use-chapter-directory";
import {
  useStartStepFailed,
  useStartStepReached,
  type RecordStartStep,
} from "./use-start-funnel";

/** A read as TanStack reports it: only what these rules look at. */
type Read<T> = { isPending: boolean; isError: boolean; data?: T | null };

/**
 * Whether the page's reads are in, and the invites waiting once they are.
 * The offers' and the school's reads are allowed to fail: the search and
 * Paste an invite link still work. `holding` is a screen's own extra wait
 * (web's read of a member's role, which decides whether they skip the page).
 */
export function findChapterWaiting<Offer>({
  known,
  current,
  userId,
  offers,
  school,
  holding = false,
}: {
  /** Signed in, with the account's chapters read. */
  known: boolean;
  /** The chapter the account is already in, when it has one. */
  current: string | null;
  userId: string | null;
  offers: Read<Offer[]>;
  school: Read<unknown>;
  holding?: boolean;
}): { settled: boolean; waiting: Offer[] } {
  const settled =
    known &&
    (!userId || !offers.isPending || offers.isError) &&
    (Boolean(current) || !school.isPending) &&
    !holding;
  return { settled, waiting: settled ? (offers.data ?? []) : [] };
}

/**
 * What the page shows once it is `ready`: its title, the chapters on Frapp
 * at the person's school (less the ones that already invited them), whether
 * Apple's Hide My Email is why nothing is waiting (#5775), whether what is
 * typed is long enough to ask the directory, and whether the search takes
 * the cursor (when it is all the page is for). A member here for a second
 * chapter (`current`) gets no search, no school list and no relay card.
 */
export function findChapterPage<
  Offer extends { chapter_id: string },
  Chapter extends { id: string },
>({
  ready,
  current,
  email,
  waiting,
  school,
  query,
}: {
  ready: boolean;
  current: string | null;
  email: string | null;
  waiting: readonly Offer[];
  school: Read<Chapter[]>;
  query: string;
}): {
  title: string;
  atSchool: Chapter[];
  relay: boolean;
  searching: boolean;
  focusSearch: boolean;
} {
  const invited = waiting.map((offer) => offer.chapter_id);
  const atSchool =
    ready && !current && !school.isError
      ? (school.data ?? []).filter((chapter) => !invited.includes(chapter.id))
      : [];
  const relay =
    ready && !current && waiting.length === 0 && isApplePrivateRelay(email);
  return {
    title: current ? FIND_CHAPTER_WORDS.anotherTitle : FIND_CHAPTER_WORDS.title,
    atSchool,
    relay,
    searching: !current && query.trim().length >= DIRECTORY_MIN_QUERY_LENGTH,
    focusSearch:
      ready && !relay && waiting.length === 0 && atSchool.length === 0,
  };
}

/**
 * What the results draw for what is typed.
 *
 * - `off`: too little typed to ask.
 * - `first`: no answer to show yet (the skeleton).
 * - `failed`: the directory didn't answer; the screen offers to ask again.
 * - `nothing` and `rows`: the directory's answer. `behind` says it answers
 *   an earlier query, not what is typed now: rows stay, dimmed, until the
 *   next answer lands, and an empty answer holds its place unseen,
 *   since "No chapter by that name." would be said of a name nobody asked.
 */
export type DirectoryAnswer =
  | { kind: "off" | "first" | "failed" }
  | { kind: "nothing"; behind: boolean }
  | { kind: "rows"; rows: ChapterDirectoryResult[]; behind: boolean };

/**
 * Reads the directory's answer for the results. `asked` is `typed` after
 * the search's wait (`useDebouncedValue`), and `search` is
 * `useChapterDirectorySearch(asked, { enabled: on })`, both held by the
 * screen for as long as it is mounted.
 *
 * An answer is `behind` while TanStack serves an earlier query's rows, and
 * also during the wait itself, when `asked` is still the last query. And a
 * search that starts again after it switched off (the field cleared, then
 * typed in) starts from `first` until `asked` has caught up once, so the
 * answer cached for the query before the gap never shows under the new one.
 */
export function useDirectoryAnswer({
  on,
  typed,
  asked,
  search,
}: {
  on: boolean;
  /** What is in the field, trimmed. */
  typed: string;
  asked: string;
  search: {
    isError: boolean;
    isPending: boolean;
    isPlaceholderData: boolean;
    data?: unknown;
  };
}): DirectoryAnswer {
  const level = on && asked.trim() === typed;
  const [caught, setCaught] = useState(level);
  if (!on && caught) setCaught(false);
  else if (level && !caught) setCaught(true);

  if (!on) return { kind: "off" };
  if (!caught && !level) return { kind: "first" };
  if (search.isError) return { kind: "failed" };
  if (search.isPending) return { kind: "first" };
  const rows = Array.isArray(search.data)
    ? (search.data as ChapterDirectoryResult[])
    : [];
  const behind = search.isPlaceholderData || !level;
  return rows.length === 0
    ? { kind: "nothing", behind }
    : { kind: "rows", rows, behind };
}

/** A chapter that is on Frapp, as its card names it. */
export type OnFrappChapter = { name: string; school: string | null };
/** What is open over the page: a chapter's card, or Paste an invite link. */
export type FindOver = { chapter: OnFrappChapter | null };

/**
 * What the card over the page shows: a chapter that is already on Frapp,
 * which says joining takes an invite and leads to pasting one (`paste`), or
 * the paste form straight away (`chapter` null). It keeps what it last
 * showed while it closes, so its words don't empty on the way out.
 */
export function useFindOver(over: FindOver | null): {
  chapter: OnFrappChapter | null;
  paste: () => void;
} {
  const [shown, setShown] = useState<FindOver>({ chapter: null });
  const [pasting, setPasting] = useState(false);
  const [was, setWas] = useState<FindOver | null>(null);
  if (over !== was) {
    setWas(over);
    if (over) {
      setShown(over);
      setPasting(over.chapter === null);
    }
  }
  return {
    chapter: pasting ? null : shown.chapter,
    paste: () => setPasting(true),
  };
}

/** Add your chapter's types: the list School and council picks from. */
export const ADD_CHAPTER_KINDS: readonly {
  value: ArchetypeKey;
  label: string;
}[] = CHAPTER_TYPE_OPTIONS.map((option) => ({
  value: option.value as ArchetypeKey,
  label: option.title,
}));

/**
 * What is typed into Add your chapter. `from` is the search it was opened
 * from, which decides whether the organization is still the person's own
 * (`addChapterDraft`).
 */
export type AddChapterDraft = {
  from: string;
  org: string;
  chapter: string;
  school: string;
  kind: ArchetypeKey | null;
};

/**
 * The draft Add your chapter opens with. Leaving the form keeps what was
 * typed (never lose work): opened again from the same search it is as it was
 * left; from another search, the organization is the new search and the
 * chapter, school and type stay.
 */
export function addChapterDraft(
  typed: string,
  kept: AddChapterDraft | null,
): AddChapterDraft {
  const from = typed.trim();
  if (kept && kept.from === from) return kept;
  return {
    from,
    org: organizationFromSearch(from),
    chapter: kept?.chapter ?? "",
    school: kept?.school ?? "",
    kind: kept?.kind ?? null,
  };
}

/**
 * The draft a by-hand choice came from, for a screen that was taken down
 * while the founder's path was open (web's page) and comes back to its form.
 * Null for a choice picked from the directory.
 */
export function addChapterDraftFromChoice(
  choice: FoundingChoice | null,
  typed: string,
): AddChapterDraft | null {
  if (!choice || choice.directoryId !== null) return null;
  return {
    from: typed.trim(),
    org: choice.identity.name,
    chapter: choice.identity.designation,
    school: choice.identity.university,
    kind: choice.archetype as ArchetypeKey,
  };
}

/** The founder's choice a draft makes, and whether it can be continued with. */
export function addChapterChoice(draft: AddChapterDraft): {
  choice: FoundingChoice;
  complete: boolean;
} {
  const choice = choiceByHand({
    org: draft.org,
    chapter: draft.chapter,
    school: draft.school,
    archetype: draft.kind ?? "",
  });
  return {
    choice,
    complete: draft.kind !== null && foundingChoiceIsComplete(choice),
  };
}

/**
 * Find your chapter's part of the start funnel (#8874). One page holds three
 * of its steps: choosing a way in, looking for the chapter, and typing in
 * one the directory doesn't list. Starting to search is the way in called
 * `start-chapter`; a page that comes back with a search already typed counts
 * only the search.
 */
export function useFindChapterFunnel({
  record,
  ready,
  searching,
  adding,
  hasChapter,
  chaptersError,
  searchError,
  offline,
  inFront = true,
}: {
  record: RecordStartStep;
  /** The page's reads are in, and it is staying. */
  ready: boolean;
  searching: boolean;
  /** Add your chapter is open. */
  adding: boolean;
  /** Undefined while the account's chapters aren't known. */
  hasChapter: boolean | undefined;
  /** Each read's error while it is failing, else null. */
  chaptersError: unknown;
  searchError: unknown;
  offline: boolean;
  /** On the phone, whether no screen is open over this one. */
  inFront?: boolean;
}): {
  /** A way in other than searching was taken. */
  goBy: (way: Exclude<StartWay, "start-chapter">) => void;
  /** A chapter was picked from the directory, or Add your chapter opened. */
  found: (how: StartFindWay) => void;
  /** The chapter picked is already on Frapp. */
  foundOnFrapp: () => void;
  /** Add your chapter's form was finished. */
  described: () => void;
} {
  const at: StartFunnelStep | null = adding
    ? "describe-chapter"
    : !ready
      ? null
      : searching
        ? "find-chapter"
        : "choose-way-in";
  const before = useRef<StartFunnelStep | null>(null);
  useEffect(() => {
    if (before.current === "choose-way-in" && at === "find-chapter") {
      record({
        step: "choose-way-in",
        outcome: "finished",
        way: "start-chapter",
        has_chapter: hasChapter,
      });
    }
    before.current = at;
  }, [at, hasChapter, record]);
  useStartStepReached(
    record,
    at ? { step: at, has_chapter: hasChapter } : null,
    inFront,
  );
  useStartStepFailed(record, "choose-way-in", chaptersError, offline);
  useStartStepFailed(record, "find-chapter", searchError, offline);
  const goBy = useCallback(
    (way: StartWay) =>
      void record({
        step: "choose-way-in",
        outcome: "finished",
        way,
        has_chapter: hasChapter,
      }),
    [hasChapter, record],
  );
  const found = useCallback(
    (how: StartFindWay) =>
      void record({ step: "find-chapter", outcome: "finished", how }),
    [record],
  );
  const foundOnFrapp = useCallback(
    () =>
      void record({
        step: "find-chapter",
        outcome: "failed",
        reason: "already_on_frapp",
      }),
    [record],
  );
  const described = useCallback(
    () => void record({ step: "describe-chapter", outcome: "finished" }),
    [record],
  );
  return { goBy, found, foundOnFrapp, described };
}

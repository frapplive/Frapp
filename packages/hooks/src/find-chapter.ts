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

import { useState } from "react";
import type { ArchetypeKey } from "@repo/org-archetypes";
import { FIND_CHAPTER_WORDS, type StartWay } from "@repo/validation";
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
 * What Find your chapter tells the start funnel (#8874), the same on web and
 * the phone. The page is two of the funnel's steps on one screen: arriving
 * is `choose-way-in`, and typing in its search is `find-chapter`. Add your
 * chapter is `describe-chapter`.
 *
 * A way in is recorded when it is taken, never guessed from typing: someone
 * searching may be looking for a chapter to join. So Start and Add, the two
 * presses only starting a chapter takes, finish both steps at once.
 *
 * - `ready`: the page's reads are in and it is this account's to use.
 * - `hasChapter`: already in a chapter, here for another; undefined while
 *   that isn't known.
 * - `looking`: enough is typed in the search to ask the directory.
 * - `adding`: Add your chapter is open over the search.
 * - `inFront`: the phone's, false while another screen is over this one, so
 *   coming back from the founder's path counts as arriving again.
 */
export function useFindChapterFunnel({
  record,
  ready,
  hasChapter,
  looking,
  adding,
  chaptersError,
  searchError,
  offline,
  inFront = true,
}: {
  record: RecordStartStep;
  ready: boolean;
  hasChapter: boolean | undefined;
  looking: boolean;
  adding: boolean;
  /** The account's chapters' read, while it is failing. */
  chaptersError: unknown;
  /** The directory's read for what is typed, while it is failing. */
  searchError: unknown;
  offline: boolean;
  inFront?: boolean;
}) {
  // Add your chapter is over the page: coming back to it from the founder's
  // path is not at the ways in again.
  useStartStepReached(
    record,
    ready && !adding
      ? { step: "choose-way-in", has_chapter: hasChapter }
      : null,
    inFront,
  );
  // One arrival between them: back from Add your chapter to the search is
  // at the search again.
  useStartStepReached(
    record,
    adding
      ? { step: "describe-chapter" }
      : ready && looking
        ? { step: "find-chapter" }
        : null,
    inFront,
  );
  useStartStepFailed(record, "choose-way-in", chaptersError, offline);
  useStartStepFailed(record, "find-chapter", searchError, offline);

  const goBy = (way: StartWay) =>
    record({
      step: "choose-way-in",
      outcome: "finished",
      way,
      has_chapter: hasChapter,
    });
  return {
    /** An invite's Join, and Start a council. */
    goBy,
    /** A searched chapter's Start: the directory had it. */
    start: () => {
      goBy("start-chapter");
      record({ step: "find-chapter", outcome: "finished", how: "directory" });
    },
    /** Add "<what was typed>": the directory didn't. */
    add: () => {
      goBy("start-chapter");
      record({ step: "find-chapter", outcome: "finished", how: "by-hand" });
    },
    /** A searched chapter that is already on Frapp: the search stops there. */
    onFrapp: () => {
      record({
        step: "find-chapter",
        outcome: "failed",
        reason: "already_on_frapp",
      });
    },
    /** Add your chapter's Continue. */
    described: () => {
      record({ step: "describe-chapter", outcome: "finished" });
    },
  };
}

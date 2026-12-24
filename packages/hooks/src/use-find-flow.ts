"use client";

/**
 * Finding your chapter, the same on web and the phone: one search over the
 * chapters Frapp knows, the invites already waiting for this account, a link
 * to paste, and typing in a chapter nobody has heard of, one thing at a time.
 * Each app draws what this says and passes what only it has (`go`); which step
 * comes next, what an answer reads as, what the house shows behind it and what
 * is recorded are decided here.
 *
 * What it hands on is a `FoundingChoice` (`holdFoundingChoice`), which starting
 * a chapter reads, or an invite's token.
 *
 * A subpath export (`@repo/hooks/use-find-flow`), like `./founding`.
 */

import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ArchetypeKey } from "@repo/org-archetypes";
import type { HouseView } from "@repo/house-scene/view";
import {
  CHAPTER_NAME_MAX_LENGTH,
  ERROR_CARD_WORDS,
  extractInviteToken,
  isApplePrivateRelay,
  resolveChapterMark,
  START_WORDS,
  type ClientAnalyticsApp,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import {
  useDirectoryAnswer,
  useFindChapterFunnel,
  type DirectoryAnswer,
} from "./find-chapter";
import {
  choiceByHand,
  choiceFromDirectoryRow,
  directoryRowName,
  foundingMarkChapter,
  heldFoundingChoice,
  holdFoundingChoice,
  organizationFromSearch,
  type FoundingChoice,
} from "./founding";
import { BARE_ROOM, chapterOnTheStreet, roomBeingStarted } from "./start-house";
import {
  CHAPTER_DIRECTORY_KEY,
  DIRECTORY_MIN_QUERY_LENGTH,
  useChapterDirectorySearch,
  type ChapterDirectoryResult,
} from "./use-chapter-directory";
import { useListChapters } from "./use-chapters";
import { useDebouncedValue } from "./use-debounced-value";
import { usePendingInvites } from "./use-invites";
import {
  SCHOOL_SEARCH_MIN_LENGTH,
  useMySchoolChapters,
  useSchoolSearch,
  type SchoolSummary,
} from "./use-schools";
import { useStartFunnel, useStartStepFailed } from "./use-start-funnel";

/** The most a search lists: the next letter finds the rest. */
const MOST_ROWS = 3;
/** Letters an organization or a school needs before the next thing is asked. */
const LEAST_LETTERS = 2;

/** The steps that type one thing each, in order. */
export const TYPED_STEPS = ["organization", "chapter", "school"] as const;
export type TypedStep = (typeof TYPED_STEPS)[number];

export type FindStep = "find" | "on-frapp" | "paste" | TypedStep | "kind";

/** What kind of organization it is, in the order they are offered. */
export const FIND_KINDS = Object.entries(START_WORDS.kinds).map(
  ([value, label]) => ({ value: value as ArchetypeKey, label }),
);

/** A chapter the search found. */
export type FoundChapter = {
  id: string;
  name: string;
  /** Its chapter and its school, or null where only its name is known. */
  detail: string | null;
  onFrapp: boolean;
  /** The directory's row, or null for one only the school's own list knows. */
  row: ChapterDirectoryResult | null;
};

/** What the search says, or null while too little is typed to ask. */
export type FindResults = {
  /**
   * - `asking`: no answer yet.
   * - `failed`: it didn't answer, or has kept them waiting too long.
   * - `answered`: `rows`, or none by that name.
   */
  state: "asking" | "failed" | "answered";
  rows: readonly FoundChapter[];
  /** `rows` (or none) answer what was typed before this. */
  behind: boolean;
  /** What was typed, as the name of a chapter to add. */
  add: string;
};

/** A school on Frapp's own list. */
export type FoundSchool = {
  id: string;
  name: string;
  /** What it is called for short, where that is something else. */
  short: string | null;
};

/** What a typed school could be. */
export type FindSchools = {
  rows: readonly FoundSchool[];
  /** `rows` answer what was typed before this. */
  behind: boolean;
};

/** What is typed about a chapter nobody has heard of. */
type Draft = {
  /** The search it was opened from, which its organization came from. */
  from: string;
  org: string;
  chapter: string;
  school: string;
  /** The school's own id, while `school` is one on Frapp's list. */
  schoolId: string | null;
  kind: ArchetypeKey | null;
};

/** Where someone is on this page, and what they have put into it. */
type Place = {
  step: FindStep;
  query: string;
  /** The chapter being typed in, kept on the way back to the search. */
  draft: Draft | null;
  /** The chapter on Frapp they picked. */
  theirs: FoundChapter | null;
};

/** The page, and whose it is. `starts` is the search a link opened it with. */
export type FindPlace = { userId: string | null; starts: string; place: Place };

/**
 * Where the page as it was left is kept, for someone who comes back from
 * starting a chapter: its screen is taken down while the next one is up.
 */
export type FindMemory = {
  read: () => FindPlace | null;
  write: (left: FindPlace | null) => void;
};

let left: FindPlace | null = null;
/** Until the app goes. A page that can be reloaded keeps it in its tab. */
const whileItRuns: FindMemory = {
  read: () => left,
  write: (next) => {
    left = next;
  },
};

/** On sign-out: what was searched for was that account's. */
export function forgetFindFlow(): void {
  left = null;
}

/**
 * From an invite to the search, for "Find another chapter": the page was left
 * where its link was pasted, and would open there again.
 */
export function searchAgain(memory: FindMemory = whileItRuns): void {
  const was = memory.read();
  if (was) memory.write({ ...was, place: { ...was.place, step: "find" } });
}

/**
 * The page as this account left it, or as a link asked for it before they had
 * signed in (`userId` null), or fresh. Never another account's.
 */
function openAt(
  was: FindPlace | null,
  userId: string | null,
  starts: string,
): FindPlace {
  const asked = was?.userId === null;
  return was &&
    (asked || was.userId === userId) &&
    (was.starts === starts || (asked && !starts)) &&
    holdsTogether(was.place)
    ? { userId, starts, place: was.place }
    : {
        userId,
        starts,
        place: { step: "find", query: starts, draft: null, theirs: null },
      };
}

/** A place kept in a tab may be from an older build of the page. */
function holdsTogether({ step, query, draft, theirs }: Place): boolean {
  return (
    step in BEFORE &&
    typeof query === "string" &&
    (draft !== null || !(isTyped(step) || step === "kind")) &&
    (theirs !== null || step !== "on-frapp")
  );
}

/** The search a link opens the page with (`?chapter=`): anyone's words. */
export function searchToStartWith(
  asked: string | readonly string[] | null | undefined,
): string {
  const words = typeof asked === "string" ? asked : (asked?.[0] ?? "");
  return words
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CHAPTER_NAME_MAX_LENGTH)
    .trim();
}

export type FindFlow = ReturnType<typeof useFindFlow>;

export function useFindFlow({
  app,
  account,
  records = true,
  offline,
  starts = "",
  memory = whileItRuns,
  waits,
  go,
}: {
  app: ClientAnalyticsApp;
  /** Whoever is signed in; `userId` is null until that is known. */
  account: { userId: string | null; email: string | null };
  /** False where nothing may be recorded (a test device). */
  records?: boolean;
  offline: boolean;
  /** What a link asked for (`searchToStartWith`). */
  starts?: string;
  memory?: FindMemory;
  waits: {
    /** How long typing rests before the search goes out. */
    typing: number;
    /** How long an answer may take before the page says it is slow. */
    slow: number;
  };
  /** The ways out of this page, each a page of the app's. */
  go: {
    /** Starting a chapter: the choice is held (`heldFoundingChoice`). */
    toFounding: () => void;
    /** An invite's own house. */
    toInvite: (token: string) => void;
    toCouncil: () => void;
    /** Back into the app, for a member. */
    home: () => void;
  };
}) {
  const { userId, email } = account;
  const signedIn = userId !== null;
  const queries = useQueryClient();

  const chapters = useListChapters({ enabled: signedIn });
  const memberships = Array.isArray(chapters.data) ? chapters.data : null;
  const known = signedIn && memberships !== null;
  /** Here from the app for a second chapter: an invite is the way into one. */
  const member = known && memberships.length > 0;
  const offers = usePendingInvites(userId);
  // Allowed to fail, and never waited for: the search and the paste work.
  const invites = known ? (offers.data ?? []) : [];

  const [open, setOpen] = useState(() => openAt(memory.read(), userId, starts));
  // Someone else signed in: the page is theirs from the start.
  if (open.userId !== userId) setOpen(openAt(memory.read(), userId, starts));
  const { place } = open;
  const move = (next: Partial<Place>) => {
    const to = { userId, starts, place: { ...place, ...next } };
    setOpen(to);
    // Kept as it happens: the next page takes this one down in the same breath.
    memory.write(to);
  };
  // A link's search is still there once they have signed in to make it.
  useEffect(() => {
    if (!signedIn && starts && !memory.read()?.userId) {
      memory.write(openAt(null, null, starts));
    }
  }, [signedIn, starts, memory]);
  // Their chapter is made, or was already there: there is nothing to find.
  useEffect(() => {
    if (member) memory.write(null);
  }, [member, memory]);

  const step: FindStep = member ? "paste" : place.step;
  const { draft, theirs, query } = place;
  const typed = oneSpaced(query);
  const searching =
    known && !member && typed.length >= DIRECTORY_MIN_QUERY_LENGTH;
  const asked = useDebouncedValue(typed, waits.typing);
  const search = useChapterDirectorySearch(asked, { enabled: searching });
  const answer = useDirectoryAnswer({ on: searching, typed, asked, search });
  const unlisted = useUnlistedChapters(searching);
  const [asks, setAsks] = useState(0);
  const slow = useWaitedLong(
    isWaiting(answer) ? `${asks} ${typed}` : null,
    waits.slow,
  );
  // Each long wait is a failure of its own, for the record.
  const tooSlow = useMemo(() => (slow ? {} : null), [slow]);

  const record = useStartFunnel({ app, enabled: signedIn && records });
  const hasChapter = known ? member : undefined;
  const funnel = useFindChapterFunnel({
    record,
    ready: known,
    searching,
    adding: isTyped(step) || step === "kind",
    hasChapter,
    chaptersError: chapters.isError ? chapters.error : null,
    searchError: answer.kind === "failed" ? search.error : tooSlow,
    offline,
  });

  const [link, setLink] = useState("");
  const [wrongLink, setWrongLink] = useState(false);
  const typeLink = (next: string) => {
    setLink(next);
    setWrongLink(false);
  };

  const found = (choice: FoundingChoice) => {
    holdFoundingChoice(choice);
    go.toFounding();
  };
  const setDraft = (next: Partial<Draft>) => {
    if (draft) move({ draft: { ...draft, ...next } });
  };

  // Still read at the last step: a name typed faster than it was looked up is
  // that school's all the same.
  const schools = useSchools(
    (step === "school" || step === "kind") && draft && !draft.schoolId
      ? oneSpaced(draft.school)
      : "",
    waits.typing,
  );
  useStartStepFailed(record, "describe-chapter", schools.error, offline);
  const pickSchool = ({ id, name }: FoundSchool) => {
    if (draft) {
      move({ step: "kind", draft: { ...draft, school: name, schoolId: id } });
    }
  };

  const relay =
    known &&
    !member &&
    !offers.isPending &&
    invites.length === 0 &&
    isApplePrivateRelay(email);

  const typedIn = isTyped(step) ? (draft?.[FIELD[step]] ?? "") : "";
  const enough = step === "chapter" || typedIn.trim().length >= LEAST_LETTERS;

  const before = step === "paste" && theirs ? "on-frapp" : BEFORE[step];
  const back = () => {
    if (member) return go.home();
    if (!before) return;
    typeLink("");
    move(before === "find" ? { step: before, theirs: null } : { step: before });
  };

  return {
    /**
     * Whether it is known who this page is for. Until then it is only the
     * room: a member would see a search that isn't theirs flash by.
     */
    known,
    /** The account's chapters didn't load: what is said, and reading again. */
    failure:
      chapters.isError && !known
        ? {
            title: ERROR_CARD_WORDS.title,
            line: errorCopy(chapters.error),
            retrying: chapters.isFetching,
            retry: () => void chapters.refetch(),
          }
        : null,
    step,
    title: titleOf(step, { theirs, member, searching }),
    house: houseAt(step, { draft, theirs }),
    member,
    /** One step back, or null at the search: there is nothing behind it. */
    back: member || before ? back : null,

    query,
    typeQuery: (next: string) =>
      move({ query: next.slice(0, CHAPTER_NAME_MAX_LENGTH) }),
    /** Whether the results have taken the place of everything at rest. */
    searching,
    results: searching ? resultsOf(answer, { typed, slow, unlisted }) : null,
    askAgain: () => {
      setAsks((count) => count + 1);
      // One that never answered is let go, or asking again would wait on it.
      void queries
        .cancelQueries({ queryKey: CHAPTER_DIRECTORY_KEY })
        .then(() => search.refetch());
    },
    pick: (chapter: FoundChapter) => {
      if (chapter.onFrapp || !chapter.row) {
        funnel.foundOnFrapp();
        move({ step: "on-frapp", theirs: chapter });
        return;
      }
      funnel.found("directory");
      found(choiceFromDirectoryRow(chapter.row, heldFoundingChoice()));
    },
    addByHand: () => {
      funnel.found("by-hand");
      move({ step: "organization", draft: draftFrom(typed, draft) });
    },

    /** Invites sent to this account's own address. */
    invites,
    openInvite: (token: string) => {
      funnel.goBy("invite");
      go.toInvite(token);
    },
    /**
     * Signed in with an address Apple made up (#5775), and nothing is waiting:
     * the likely reason their chapter can't be found.
     */
    relay,
    /**
     * That another account may be the one: someone who used Frapp before may
     * have come back with another address, and their chapter is there. Apple's
     * hidden address says so itself (`relay`).
     */
    otherAccount: otherAccount(step, { theirs, email, relay }),
    startCouncil: () => {
      funnel.goBy("start-council");
      go.toCouncil();
    },

    /** The chapter on Frapp that was picked. */
    theirs,

    paste: () => move({ step: "paste" }),
    link,
    typeLink,
    /** Under the field, until it is typed in again. */
    linkError: wrongLink ? START_WORDS.badLink : null,
    openLink: () => {
      const token = extractInviteToken(link);
      setWrongLink(!token);
      if (!token) {
        record({
          step: "choose-way-in",
          outcome: "failed",
          reason: "wrong_link",
          has_chapter: hasChapter,
        });
        return;
      }
      funnel.goBy("paste-link");
      go.toInvite(token);
    },

    /** What is typed at a step that types one thing. */
    typedIn,
    typeIn: (next: string) => {
      if (!isTyped(step)) return;
      setDraft({
        [FIELD[step]]: next,
        // Another name is another school's, or nobody's.
        ...(step === "school" && { schoolId: null }),
      });
    },
    /**
     * The schools it could be while one is typed, or null for none: the field
     * works alone, so there is nothing to say of a search that failed.
     */
    schools:
      step === "school" && schools.rows.length > 0
        ? { rows: schools.rows, behind: schools.behind }
        : null,
    /** A school from the list is the answer, and goes on. */
    pickSchool,
    /** Whether that is enough to go on. */
    enough,
    next: () => {
      if (!isTyped(step) || !enough) return;
      if (schools.named) pickSchool(schools.named);
      else move({ step: AFTER[step] });
    },
    kind: draft?.kind ?? null,
    pickKind: (kind: ArchetypeKey) => {
      if (!draft) return;
      const { named } = schools;
      const whole = {
        ...draft,
        kind,
        ...(named && { school: named.name, schoolId: named.id }),
      };
      move({ draft: whole });
      funnel.described();
      found(choiceByHand({ ...whole, archetype: kind }));
    },
  };
}

/** The step behind each; the search has none. */
const BEFORE: Record<FindStep, FindStep | null> = {
  find: null,
  "on-frapp": "find",
  paste: "find",
  organization: "find",
  chapter: "organization",
  school: "chapter",
  kind: "school",
};
const FIELD: Record<TypedStep, "org" | "chapter" | "school"> = {
  organization: "org",
  chapter: "chapter",
  school: "school",
};
const AFTER: Record<TypedStep, FindStep> = {
  organization: "chapter",
  chapter: "school",
  school: "kind",
};

function isTyped(step: FindStep): step is TypedStep {
  return (TYPED_STEPS as readonly string[]).includes(step);
}

function oneSpaced(words: string): string {
  return words.replace(/\s+/g, " ").trim();
}

/**
 * The chapter to type in, from what was searched for. What was typed before is
 * kept: all of it from the same search, and all but the organization from
 * another.
 */
function draftFrom(from: string, kept: Draft | null): Draft {
  if (kept?.from === from) return kept;
  return {
    chapter: "",
    school: "",
    schoolId: null,
    kind: null,
    ...kept,
    from,
    org: organizationFromSearch(from),
  };
}

/** What a step is called, the line under it, and whether that is up. */
function titleOf(
  step: FindStep,
  {
    theirs,
    member,
    searching,
  }: { theirs: FoundChapter | null; member: boolean; searching: boolean },
): { label: string; line: string | null; shown: boolean } {
  switch (step) {
    case "find":
      // It steps away for the results.
      return { label: START_WORDS.findTitle, line: null, shown: !searching };
    case "on-frapp":
      return {
        label: START_WORDS.alreadyOn(theirs?.name ?? ""),
        line: null,
        shown: true,
      };
    case "paste":
      return member
        ? { label: START_WORDS.joinAnother, line: null, shown: true }
        : { label: START_WORDS.pasteLink, line: null, shown: false };
    case "kind":
      return { label: START_WORDS.kindTitle, line: null, shown: true };
    // The field's own label says these.
    case "organization":
    case "chapter":
    case "school":
      return { label: START_WORDS[step], line: null, shown: false };
  }
}

function otherAccount(
  step: FindStep,
  {
    theirs,
    email,
    relay,
  }: { theirs: FoundChapter | null; email: string | null; relay: boolean },
): { who: string | null; ask: string | null } | null {
  if (step === "on-frapp" && theirs) {
    return { who: null, ask: START_WORDS.alreadyIn(theirs.name) };
  }
  if (step !== "find" || relay) return null;
  return { who: email ? START_WORDS.signedInAs(email) : null, ask: null };
}

/**
 * What the house shows: the bare room to search in, a chapter's own house with
 * its door shut when it is on Frapp already, and a chapter going up on the
 * wall as it is typed. Its colour comes with the next step.
 */
function houseAt(
  step: FindStep,
  { draft, theirs }: Pick<Place, "draft" | "theirs">,
): HouseView {
  if (theirs && (step === "on-frapp" || step === "paste")) {
    const house = theirHouse(theirs);
    // Up to the door, with the link in hand.
    return step === "paste" ? { ...house, place: "porch" } : house;
  }
  if (draft && (isTyped(step) || step === "kind")) {
    return {
      ...roomBeingStarted({
        name: draft.org,
        designation: draft.chapter,
        school: draft.school,
      }),
      look: step === "organization" ? "name" : "wall",
    };
  }
  return { ...BARE_ROOM, look: "name" };
}

/**
 * The house of a chapter this person isn't in: only what the directory says of
 * it, the letters and colour of its organization, never the chapter's own.
 */
function theirHouse({ row, name }: FoundChapter): HouseView {
  if (!row) return chapterOnTheStreet({ name });
  const choice = choiceFromDirectoryRow(row, null);
  return chapterOnTheStreet(
    { name, accent: choice.identity.colorAccent },
    resolveChapterMark(foundingMarkChapter(choice)).text,
  );
}

/**
 * The chapters on Frapp at this person's school that the directory has no row
 * for (no `org_letters`): the search can't find those, and without them
 * someone would start a chapter that is already here (#7767).
 */
function useUnlistedChapters(on: boolean): { id: string; name: string }[] {
  const school = useMySchoolChapters({ enabled: on });
  if (!Array.isArray(school.data)) return [];
  return school.data.filter((chapter) => chapter.org_letters === null);
}

/**
 * The schools on Frapp's own list that `typed` could be ("" looks for none),
 * and the one it names in full. A council finds a chapter by its school's id,
 * which a name typed by hand doesn't have.
 */
function useSchools(
  typed: string,
  wait: number,
): FindSchools & { named: FoundSchool | null; error: unknown } {
  const on = typed.length >= SCHOOL_SEARCH_MIN_LENGTH;
  const asked = useDebouncedValue(on ? typed : "", wait);
  const search = useSchoolSearch(asked, { enabled: on });
  const answer = on && asked && !search.isError ? search.data : undefined;
  // The last answer stays up until the next, or the list would come and go
  // with every letter.
  const [last, setLast] = useState<readonly SchoolSummary[]>(NO_SCHOOLS);
  const kept = on && !search.isError ? (answer ?? last) : NO_SCHOOLS;
  if (kept !== last) setLast(kept);

  const answered = answer !== undefined && asked === typed;
  const called = answered
    ? answer.filter(({ name, short_name }) =>
        [name, short_name].some((each) => isSame(each, typed)),
      )
    : [];
  return {
    rows: kept.slice(0, MOST_ROWS).map(schoolOf),
    behind: !answered,
    // Two schools by one short name: only they know which.
    named: called.length === 1 ? schoolOf(called[0]!) : null,
    error: on && search.isError ? search.error : null,
  };
}

const NO_SCHOOLS: readonly SchoolSummary[] = [];

function schoolOf({ id, name, short_name }: SchoolSummary): FoundSchool {
  return { id, name, short: short_name === name ? null : short_name };
}

function isSame(name: string, typed: string): boolean {
  return oneSpaced(name).toLowerCase() === typed.toLowerCase();
}

/** Whether every word typed starts a word of the name, as the search asks. */
function isCalled(name: string, typed: string): boolean {
  const words = name.toLowerCase().split(/\s+/);
  return typed
    .toLowerCase()
    .split(" ")
    .every((start) => words.some((word) => word.startsWith(start)));
}

function resultsOf(
  answer: DirectoryAnswer,
  {
    typed,
    slow,
    unlisted,
  }: {
    typed: string;
    slow: boolean;
    unlisted: readonly { id: string; name: string }[];
  },
): FindResults {
  const rows = [
    ...unlisted
      .filter(({ name }) => isCalled(name, typed))
      .map(({ id, name }) => ({
        id,
        name,
        detail: null,
        onFrapp: true,
        row: null,
      })),
    ...(answer.kind === "rows" ? answer.rows.map(rowOf) : []),
  ].slice(0, MOST_ROWS);
  return {
    state:
      answer.kind === "failed" || slow
        ? "failed"
        : answer.kind === "rows" || answer.kind === "nothing"
          ? "answered"
          : "asking",
    rows,
    behind: "behind" in answer && answer.behind,
    add: organizationFromSearch(typed),
  };
}

function rowOf(row: ChapterDirectoryResult): FoundChapter {
  const name = directoryRowName({ ...row, chapter_designation: null });
  return {
    id: row.id,
    name: name || directoryRowName(row),
    detail: [name && row.chapter_designation, row.university]
      .filter(Boolean)
      .join(" · "),
    onFrapp: row.on_frapp === true,
    row,
  };
}

function isWaiting(answer: DirectoryAnswer): boolean {
  return answer.kind === "first" || ("behind" in answer && answer.behind);
}

/** Whether `what` has been waited for longer than `ms`; null waits for nothing. */
function useWaitedLong(what: string | null, ms: number): boolean {
  const [long, setLong] = useState<string | null>(null);
  useEffect(() => {
    if (what === null) return;
    const timer = setTimeout(() => setLong(what), ms);
    return () => {
      clearTimeout(timer);
      setLong(null);
    };
  }, [what, ms]);
  return what !== null && long === what;
}

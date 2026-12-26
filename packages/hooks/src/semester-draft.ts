"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { formatDay, formatWeekdayDay } from "@repo/formatting";
import { memberViewVocabulary, titleCase, vocab } from "@repo/org-archetypes";
import {
  SEMESTER_SETTINGS_COPY,
  UNSAVED_CHANGES_WORDS,
  newSemesterDefaults,
  semesterRolloverOpensOn,
} from "@repo/validation";
import { readKeptDraft, useKeptDraftKeys, writeKeptDraft } from "./kept-drafts";
import { useCurrentChapter } from "./use-chapters";
import { useSemesters, type SemesterArchive } from "./use-semesters";

/**
 * Settings › Semester's "Start a new semester" draft (3F4, #7446; R15Settings
 * "Starting a new semester" and "An unsaved change"), the one rule web's page
 * (`apps/web/frapp/settings/semester-page.tsx`) and the phone's screens
 * (`apps/mobile/frapp/settings/semester-screen.tsx`) share.
 *
 * Paul's 11:01 AM pick: going back keeps the draft and its row says Draft;
 * only a way out that would lose it asks. So the draft lives outside the
 * page, in the kept-drafts store (`kept-drafts.ts`), keyed by the signed-in
 * user and the chapter:
 *
 * - **Kept:** Back, another settings page, closing Settings, leaving for
 *   chat, and on the phone the swipe back. None of these ask.
 * - **Cleared:** a semester started from it (the rollover landed), and
 *   "Discard draft" on the new-semester page, which asks first ("Discard
 *   this draft?"), as it is the one way out that loses it and the member
 *   chose it. Sign-out, another account and another chapter drop every kept
 *   draft with the rest (`dropAllKeptDrafts`, in each app's client
 *   provider), and a reload or a closed app starts fresh, as every kept
 *   draft does: the store is in memory.
 *
 * Dates are `null` until the officer picks one, so the page shows the dates
 * the archives imply (`newSemesterDefaults`) without copying them into the
 * draft: a draft kept across a rollover would otherwise hold last semester's
 * first day, and an untouched page is not a draft.
 */
export type SemesterDraft = {
  label: string;
  start: string | null;
  end: string | null;
  /** Off unless turned on: promotion rewrites roles across the chapter. */
  promoteNewMembers: boolean;
};

export const EMPTY_SEMESTER_DRAFT: SemesterDraft = Object.freeze({
  label: "",
  start: null,
  end: null,
  promoteNewMembers: false,
});

/** The kept-drafts form name the draft is kept under. */
const SEMESTER_DRAFT_FORM = "new-semester";

/** Whether the officer has put anything in: a name, a day or the switch. */
export function isDraftStarted(
  draft: SemesterDraft | null | undefined,
): boolean {
  if (!draft) return false;
  return (
    draft.label.trim() !== "" ||
    draft.start !== null ||
    draft.end !== null ||
    draft.promoteNewMembers
  );
}

// The kept-drafts store has no listeners of its own; the Semester row and
// the new page both read the draft, so each write here tells them.
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

/**
 * The draft for the signed-in member in the active chapter, and the two ways
 * it changes. `update` keeps it only while it holds something, so clearing
 * every field by hand leaves no Draft behind.
 */
export function useSemesterDraft(): {
  draft: SemesterDraft;
  started: boolean;
  update: (patch: Partial<SemesterDraft>) => void;
  clear: () => void;
} {
  const key = useKeptDraftKeys().draft(SEMESTER_DRAFT_FORM);
  const draft = useSyncExternalStore(
    subscribe,
    () => readKeptDraft<SemesterDraft>(key) ?? EMPTY_SEMESTER_DRAFT,
    () => EMPTY_SEMESTER_DRAFT,
  );
  const update = useCallback(
    (patch: Partial<SemesterDraft>) => {
      const next = {
        ...(readKeptDraft<SemesterDraft>(key) ?? EMPTY_SEMESTER_DRAFT),
        ...patch,
      };
      writeKeptDraft(key, isDraftStarted(next) ? next : null);
      notify();
    },
    [key],
  );
  const clear = useCallback(() => {
    writeKeptDraft(key, null);
    notify();
  }, [key]);
  return useMemo(
    () => ({ draft, started: isDraftStarted(draft), update, clear }),
    [draft, update, clear],
  );
}

/** The words both apps add to `SEMESTER_SETTINGS_COPY` for the new look. */
export const SEMESTER_PAGE_WORDS = {
  /** The Start row's value while it holds an unfinished draft. */
  draft: "Draft",
  /** The quiet way to throw the draft away, on the new-semester page. */
  discardDraft: "Discard draft",
  discardTitle: "Discard this draft?",
  discardLine:
    "The name and dates you entered for the new semester are cleared.",
  keep: UNSAVED_CHANGES_WORDS.keep,
  discard: UNSAVED_CHANGES_WORDS.discard,
  /** "Since Monday, August 24", or since the chapter joined. */
  since: (day: string | null) =>
    SEMESTER_SETTINGS_COPY.currentValue(day ? formatWeekdayDay(day) : null),
  /** An archive's dates, as the board writes them: "January 12 to May 9". */
  range: (start: string, end: string) =>
    `${formatDay(start) ?? start} to ${formatDay(end) ?? end}`,
} as const;

/** Where the read of the chapter's archived semesters stands. */
export type SemesterArchivesStatus = "loading" | "error" | "ready";

/**
 * The archives the page lists, newest first as they were filed, and where
 * the read stands. A read that is waiting on the network with nothing kept
 * says it failed, with Retry, rather than loading forever.
 */
export function useSemesterArchives(): {
  status: SemesterArchivesStatus;
  archives: SemesterArchive[];
  retry: () => void;
  retrying: boolean;
} {
  const query = useSemesters();
  // The archives wait for the space's own read, so that one held by the
  // connection holds them too.
  const chapterPaused = useCurrentChapter().fetchStatus === "paused";
  const { data, isError, fetchStatus, refetch } = query;
  const archives = useMemo(
    () =>
      (Array.isArray(data) ? (data as SemesterArchive[]) : [])
        .slice()
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [data],
  );
  return {
    status:
      data !== undefined
        ? "ready"
        : isError || fetchStatus === "paused" || chapterPaused
          ? "error"
          : "loading",
    archives,
    retry: () => void refetch(),
    retrying: fetchStatus === "fetching",
  };
}

/**
 * The chapter's word for a member not yet initiated, as a role's name
 * ("New Member", "Aspirant"), for "Make every New Member a full member".
 */
export function useSemesterPledgeTerm(): string {
  const chapter = useCurrentChapter();
  return titleCase(
    vocab(
      "pledge",
      memberViewVocabulary(
        chapter.data as Parameters<typeof memberViewVocabulary>[0],
      ),
    ),
  );
}

/**
 * The new-semester page's form, read from the draft and the archives: the
 * name and days it would send, and why Start can't be pressed yet (null when
 * it can). The days fall back to the ones the archives imply.
 */
export function newSemesterForm({
  draft,
  status,
  archives,
  today,
  now = new Date(),
}: {
  draft: SemesterDraft;
  status: SemesterArchivesStatus;
  archives: readonly SemesterArchive[];
  /** The caller's `localIsoDate(new Date())`. */
  today: string;
  now?: Date;
}): {
  name: string;
  start: string;
  end: string;
  /** The month's one new semester is spent: "From January 1". */
  opensOn: string | null;
  unmet: string | null;
} {
  const known = status === "ready";
  const defaults = newSemesterDefaults(known ? archives : [], today);
  const name = draft.label.trim();
  const start = draft.start ?? defaults.start;
  const end = draft.end ?? defaults.end;
  const opensOnDay = known ? semesterRolloverOpensOn(archives, now) : null;
  const opensOn = opensOnDay
    ? SEMESTER_SETTINGS_COPY.opensOn(formatDay(opensOnDay) ?? opensOnDay)
    : null;
  const unmet =
    status === "error"
      ? SEMESTER_SETTINGS_COPY.loadFailed
      : status === "loading"
        ? SEMESTER_SETTINGS_COPY.waitingForArchives
        : (opensOn ??
          (name === ""
            ? SEMESTER_SETTINGS_COPY.nameFirst
            : !start || !end
              ? SEMESTER_SETTINGS_COPY.pickDates
              : null));
  return { name, start, end, opensOn, unmet };
}

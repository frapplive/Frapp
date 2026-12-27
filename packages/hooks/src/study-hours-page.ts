"use client";

import { useEffect, useMemo, useState } from "react";
import { canTryAgain, failureLine } from "./error-copy";
import {
  EMPTY_STUDY_DRAFT,
  STUDY_HOURS_WORDS,
  findStudyCandidates,
  myStudyRows,
  stepStudyWeek,
  studyClock,
  studyDraftBody,
  studyDraftFor,
  studyDraftUnmet,
  studyOwedRows,
  studyPersonWeeks,
  studyPickGroups,
  studySince,
  studyTimerFull,
  studyTimerSeconds,
  studyTotals,
  studyWeekLabel,
  thisStudyWeek,
  toggleStudyGroup,
  type StudyHoursDraft,
  type StudyOwed,
} from "./study-hours";
import { durationWords } from "./profile-records";
import type { Tell } from "./use-failure-line";
import { useNowDate } from "./use-now";
import {
  useClearStudyHours,
  useMemberStudyHours,
  useMyStudyHours,
  useNextStudySessions,
  useRefreshStudyHours,
  useRemoveStudySession,
  useSetStudyHours,
  useStartStudyTimer,
  useStopStudyTimer,
  useStudyCandidates,
  useStudyHoursSemester,
  useStudyHoursWeek,
} from "./use-study-hours";

/**
 * What the study hours screens hold and do, once for both apps (#8758): the
 * member's Study list with its timer (`frapp/profile`), and the page whoever
 * manages study hours works from, one person's page and the form
 * (`frapp/settings/study-hours.tsx`). Words and lines are `study-hours.ts`.
 */

const WORDS = STUDY_HOURS_WORDS;

// ── The member's own ────────────────────────────────────────────────────

/** The time now, by the second while `on`. */
function useSecondsWhile(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [on]);
  return now;
}

/** How often a full timer asks again, until the read says it has stopped. */
const FULL_TIMER_ASKS_EVERY_MS = 15_000;

/**
 * The timer that is running, ticking. Its own hook, for the one component
 * that draws the clock, so a second passing redraws that and not the list.
 * `onFull` runs when it reaches the length the server stops it at, and again
 * while it still shows: a device whose clock runs ahead asks too early.
 */
export function useStudyClock(startedAt: string, onFull: () => void) {
  const now = useSecondsWhile(true);
  const full = studyTimerFull(startedAt, now);
  useEffect(() => {
    if (!full) return;
    onFull();
    const again = setInterval(onFull, FULL_TIMER_ASKS_EVERY_MS);
    return () => clearInterval(again);
    // From when it fills: `onFull` is a new function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  return {
    clock: studyClock(studyTimerSeconds(startedAt, now)),
    since: studySince(startedAt, new Date(now)),
  };
}

/** Your Hours page's Study list: the timer, what's next, and this semester's. */
export function useMyStudyPage({
  tell,
  enabled = true,
}: {
  tell: Tell;
  enabled?: boolean;
}) {
  const query = useMyStudyHours({ enabled });
  const start = useStartStudyTimer();
  const stop = useStopStudyTimer();
  const refresh = useRefreshStudyHours();
  const now = useNowDate();
  const next = useNextStudySessions(now, { enabled });
  const rows = useMemo(
    () => (query.data ? myStudyRows(query.data, now) : []),
    [query.data, now],
  );
  const startTimer = () => {
    start.mutate(undefined, {
      onError: (error) =>
        tell(
          failureLine(error, WORDS.startFailed),
          "failed",
          canTryAgain(error) ? startTimer : undefined,
        ),
    });
  };
  const stopTimer = () => {
    stop.mutate(undefined, {
      onSuccess: (session) => {
        const minutes = session?.total_foreground_minutes ?? 0;
        tell(
          minutes > 0 ? WORDS.stopped(durationWords(minutes)) : WORDS.tooShort,
        );
      },
      onError: (error) =>
        tell(
          failureLine(error, WORDS.stopFailed),
          "failed",
          canTryAgain(error) ? stopTimer : undefined,
        ),
    });
  };
  return {
    query,
    running: query.data?.running ?? null,
    /** The server's answer: no timer for someone study hours leave out. */
    canStart: query.data?.can_start ?? false,
    /** A press is on its way: the button waits. */
    busy: start.isPending || stop.isPending,
    start: startTimer,
    stop: stopTimer,
    /** The timer filled up, so the server has stopped it. */
    refresh,
    next: next.sessions,
    /** What stands over this semester's is still out: the list waits for it. */
    nextComing: next.coming,
    rows,
  };
}

/** Taking a solo session off, asked first: the member's own, or the chair's. */
export function useTakeOffStudy({ tell }: { tell: Tell }) {
  const remove = useRemoveStudySession();
  const [asked, setAsked] = useState<{ id: string; length: string } | null>(
    null,
  );
  return {
    asked,
    ask: (row: { id: string; length: string }) =>
      setAsked({ id: row.id, length: row.length }),
    close: () => {
      if (!remove.isPending) setAsked(null);
    },
    pending: remove.isPending,
    confirm: () => {
      if (!asked || remove.isPending) return;
      remove.mutate(asked.id, {
        onSuccess: () => tell(WORDS.takenOff),
        onError: (error) =>
          tell(failureLine(error, WORDS.takeOffFailed), "failed"),
        onSettled: () => setAsked(null),
      });
    },
  };
}

// ── Whoever manages study hours ─────────────────────────────────────────

export type StudyHoursPageView = "owe" | "everyone";

/**
 * The page's two views: who owes hours, a week at a time, and everyone's
 * semester. A week or a semester stepped to stays while the other is open.
 * `opensOn` is the past semester an address names, whose list it came from.
 */
export function useStudyHoursPage(opensOn: string | null = null) {
  const now = useNowDate();
  const thisWeek = thisStudyWeek(now);
  const [view, setView] = useState<StudyHoursPageView>(
    opensOn ? "everyone" : "owe",
  );
  // `null` is the week running now, so the page moves on with it.
  const [stepped, setStepped] = useState<string | null>(null);
  const [semester, setSemester] = useState<string | null>(opensOn);
  const week = stepped ?? thisWeek;
  const owed = useStudyHoursWeek(week, { enabled: view === "owe" });
  const totals = useStudyHoursSemester(semester, {
    enabled: view === "everyone",
  });
  const stepWeek = (by: number) => {
    const to = stepStudyWeek(week, by);
    setStepped(to >= thisWeek ? null : to);
  };
  return {
    view,
    setView,
    /** The past semester a person opened from here is shown in, or `null`. */
    past: view === "everyone" ? semester : null,
    week: {
      label: studyWeekLabel(week, now),
      /** Only this week's list can be changed: an earlier one is a record. */
      current: week === thisWeek,
      previous: () => stepWeek(-1),
      next: week < thisWeek ? () => stepWeek(1) : null,
      query: owed,
      rows: owed.data ? studyOwedRows(owed.data, now) : null,
    },
    semester: {
      query: totals,
      totals: totals.data ? studyTotals(totals.data) : null,
      step: setSemester,
    },
  };
}

/** One person's hours in a semester (now's for `null`), week by week. */
export function useStudyPersonPage(
  userId: string,
  semester: string | null,
  options: { brief?: boolean } = {},
) {
  const now = useNowDate();
  const query = useMemberStudyHours(userId, semester);
  return {
    query,
    person: query.data ?? null,
    /** Said in place of the weeks when there are none. */
    nothing: semester ? WORDS.nothingThatSemester : WORDS.nothingThisSemester,
    weeks: query.data
      ? studyPersonWeeks(query.data, { brief: options.brief, now })
      : [],
  };
}

/** Taking someone off the list, asked first. */
export function useTakeOffStudyList({ tell }: { tell: Tell }) {
  const clear = useClearStudyHours();
  const [asked, setAsked] = useState<{ userId: string; name: string } | null>(
    null,
  );
  return {
    asked,
    ask: (row: { userId: string; name: string }) =>
      setAsked({ userId: row.userId, name: row.name }),
    close: () => {
      if (!clear.isPending) setAsked(null);
    },
    pending: clear.isPending,
    confirm: () => {
      if (!asked || clear.isPending) return;
      clear.mutate(asked.userId, {
        onSuccess: () => tell(WORDS.offListDone(asked.name)),
        onError: (error) =>
          tell(failureLine(error, WORDS.offListFailed(asked.name)), "failed"),
        onSettled: () => setAsked(null),
      });
    },
  };
}

/** Who the form is about: people picked in it, or one person it opened on. */
export type StudyHoursFormFor =
  { userId: string; name: string; owed: StudyOwed | null } | "new";

function draftsMatch(a: StudyHoursDraft, b: StudyHoursDraft): boolean {
  return (
    a.hours === b.hours &&
    a.kind === b.kind &&
    a.dueOn === b.dueOn &&
    a.userIds.size === b.userIds.size &&
    [...a.userIds].every((id) => b.userIds.has(id))
  );
}

/**
 * The form that sets hours: who (unless it opened on someone), how many, and
 * every week or once by a day. Saving replaces what each of them owed.
 */
export function useStudyHoursForm({
  about,
  tell,
  onSaved,
}: {
  about: StudyHoursFormFor;
  tell: Tell;
  onSaved: () => void;
}) {
  const now = useNowDate();
  const picking = about === "new";
  const [opened] = useState<StudyHoursDraft>(() =>
    about === "new"
      ? EMPTY_STUDY_DRAFT
      : studyDraftFor(about.userId, about.owed, now),
  );
  const [held, setDraft] = useState(opened);
  const [find, setFind] = useState("");
  const owing = useStudyHoursWeek(thisStudyWeek(now), { enabled: picking });
  const owed = useMemo(
    () =>
      (owing.data?.members ?? []).map((member) => ({
        userId: member.user_id,
        owed: member.owed,
      })),
    [owing.data],
  );
  const { read, people } = useStudyCandidates(owed, { enabled: picking });
  const save = useSetStudyHours();
  const set = (patch: Partial<StudyHoursDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  // Someone picked who has left the chapter since, or whom study hours now
  // leave out, is no longer listed, so they couldn't be unpicked, and one of them refuses the whole save.
  const draft = useMemo((): StudyHoursDraft => {
    if (!picking || !read.data) return held;
    const here = new Set(people.map((person) => person.userId));
    const userIds = new Set([...held.userIds].filter((id) => here.has(id)));
    return userIds.size === held.userIds.size ? held : { ...held, userIds };
  }, [picking, read.data, held, people]);
  const unmet = studyDraftUnmet(draft, now);
  return {
    picking,
    draft,
    set,
    unmet,
    changed: !draftsMatch(draft, opened),
    saving: save.isPending,
    /** The day hours can be due: today or later. */
    today: now,
    // Who.
    read,
    people,
    find,
    setFind,
    found: useMemo(() => findStudyCandidates(people, find), [people, find]),
    groups: studyPickGroups(people, draft.userIds),
    toggle: (userId: string) =>
      setDraft((current) => {
        const userIds = new Set(current.userIds);
        if (!userIds.delete(userId)) userIds.add(userId);
        return { ...current, userIds };
      }),
    toggleGroup: (key: "new" | "everyone") =>
      setDraft((current) => ({
        ...current,
        userIds: toggleStudyGroup(people, current.userIds, key),
      })),
    save: () => {
      if (unmet || save.isPending) return;
      save.mutate(studyDraftBody(draft), {
        onSuccess: () => {
          tell(WORDS.saved(draft.userIds.size));
          onSaved();
        },
        onError: (error) =>
          tell(failureLine(error, WORDS.saveFailed), "failed"),
      });
    },
  };
}

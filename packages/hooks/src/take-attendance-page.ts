"use client";

import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { dayDelta, formatClockShort } from "@repo/formatting";
import { foldForSearch } from "./channel-members";
import { memberLabel } from "./display-names";
import { EVENT_PAGE_WORDS, useEventPage, type EventDetail } from "./event-page";
import {
  fraternalRank,
  rollCallComparator,
  usesFraternalOrder,
  type FraternalRankMember,
} from "./fraternal-order";
import { durationWords } from "./profile-records";
import { canManageStudyHours, thisStudyWeek } from "./study-hours";
import {
  studyMarkedHere,
  studyMarking,
  type StudyMarking,
} from "./study-marking";
import { useMembers } from "./use-members";
import { useNow } from "./use-now";
import { usePledgeClasses } from "./use-pledge-classes";
import {
  TAKE_ATTENDANCE_REFUSALS,
  takeAttendanceKeys,
  takeAttendanceRefusal,
  useAttendanceRoster,
  useMarkAllHere,
  useSetAttendanceMark,
  type AttendanceMark,
  type AttendanceRoster,
  type AttendanceRosterRow,
} from "./use-take-attendance";
import { useStudyHoursWeek } from "./use-study-hours";
import { useMyPermissions, useViewerUserId } from "./use-user";
import type { Tell } from "./use-failure-line";

export { rollCallComparator } from "./fraternal-order";

/**
 * Take / Edit attendance in the new look (cutover 3A7, #7006; boards
 * R3Attend, R3Phones' fourth phone, R15Calendar's "finding a name";
 * `spec/behavior/events.md` § Take attendance). Both apps draw what
 * {@link useTakeAttendancePage} answers, in the same order and the same
 * words ({@link TAKE_ATTENDANCE_WORDS}): web at `/events?event=<id>&attend=1`
 * (`apps/web/frapp/events/take-attendance.tsx`), the phone at
 * `/attendance?id=<id>` (`apps/mobile/frapp/events/take-attendance.tsx`).
 *
 * The list is the roster read (`useAttendanceRoster`), one list in the
 * chapter's fraternal order when it keeps one (#6526, #6529), as the
 * Directory sorts (`fraternal-order.ts` owns the rule), each row led by the
 * member's place in it (`fraternalRank`). A chapter with none reads by name,
 * with no numbers.
 *
 * Rows stay put: a mark changes its row in place (#6529). Above the list,
 * Everyone or Not marked; under Not marked, a row marked during this visit
 * stays where it is until the filter is picked again, so a row never jumps
 * from under the thumb mid-tap.
 *
 * A mark shows at once (roll call is a tap per person) and goes back if the
 * server refuses it; the write's own invalidation then re-reads what stands.
 *
 * At an event that counts study hours (`study` set, #8758) a row is one
 * press, Here, which gives the whole session's hours, and the hours it gave,
 * which can be changed or taken back; a mark that gave none shows as the mark
 * it is (`study-marking.ts`).
 */

/** The three marks an organizer gives, in the row's order. */
export const TAKE_ATTENDANCE_MARKS = ["PRESENT", "LATE", "EXCUSED"] as const;
export type TakeAttendanceMark = (typeof TAKE_ATTENDANCE_MARKS)[number];

export const TAKE_ATTENDANCE_WORDS = {
  take: EVENT_PAGE_WORDS.takeAttendance,
  edit: EVENT_PAGE_WORDS.editAttendance,
  done: "Done",
  loading: "Loading the list",
  cantLoad: "Couldn't load who's on this event",
  find: "Find a name or number",
  /** The filter above the list, and what it is for a screen reader. */
  filter: "Who to show",
  everyone: "Everyone",
  notMarked: "Not marked",
  markAll: (count: number) => `Mark all ${count} here`,
  /** A row's place in the fraternal order, read aloud after the name. */
  place: (place: number) => `number ${place}`,
  /** Find a name's heading: "3 names of 50". */
  matches: (count: number, of: number) =>
    `${count} ${count === 1 ? "name" : "names"} of ${of}`,
  noMatches: "No one by that name or number.",
  nobody: "Nobody is on this event's list yet.",
  allMarked: "Everyone is marked.",
  /** Why the screen has no list (`status: "closed"`). */
  closed: {
    not_yours: TAKE_ATTENDANCE_REFUSALS["attendance.organizer_only"],
    not_open: TAKE_ATTENDANCE_REFUSALS["attendance.mark.not_open"],
  },
  you: "You",
  /** The row's three choices, and what they are for a screen reader. */
  marks: {
    PRESENT: "Here",
    LATE: "Late",
    EXCUSED: "Excused",
  } satisfies Record<TakeAttendanceMark, string>,
  markOf: (name: string) => `${name}'s attendance`,
  /** The tally's parts: "38 here · 1 late · 1 excused · 10 not marked". */
  tally: {
    here: (count: number) => `${count} here`,
    late: (count: number) => `${count} late`,
    excused: (count: number) => `${count} excused`,
    notMarked: (count: number) => `${count} not marked`,
    absent: (count: number) => `${count} absent`,
  },
  markFailed: "Couldn't save that mark.",
  markAllFailed: "Couldn't mark everyone here.",
  alreadyMarked: (count: number) => `${count} already had a mark, so kept it`,
  notInvited: (count: number) =>
    `${count} ${count === 1 ? "isn't" : "aren't"} on this event's list`,
} as const;

/** The verb each mark reads with on a row's line: "Marked late by …". */
const MARKED_AS: Record<"PRESENT" | "LATE" | "EXCUSED" | "ABSENT", string> = {
  PRESENT: "here",
  LATE: "late",
  EXCUSED: "excused",
  ABSENT: "absent",
};

/**
 * When a mark was set, as the row's line ends it (R3Attend): "just now",
 * "at 7:02 PM" today, "yesterday at 7:02 PM", "on Thursday" within the
 * week, otherwise "on November 3".
 */
export function markedWhen(value: unknown, now: Date): string | null {
  if (typeof value !== "string" || !value) return null;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  const ago = now.getTime() - at.getTime();
  // A mark made on this device can read a moment ahead of the screen's
  // clock (it ticks by the minute), so ahead counts as just now too.
  if (ago < 60_000) return "just now";
  const days = dayDelta(now, at);
  const clock = formatClockShort(at);
  if (days >= 0) return `at ${clock}`;
  if (days === -1) return `yesterday at ${clock}`;
  if (days > -7) {
    return `on ${at.toLocaleDateString(undefined, { weekday: "long" })}`;
  }
  const sameYear = at.getFullYear() === now.getFullYear();
  return `on ${at.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  })}`;
}

/** A row's quiet line, and whether it asks for a look (an excuse waiting). */
export type TakeAttendanceLine = { text: string; tone: "muted" | "warn" };

/**
 * The quiet line under a name (R3Attend): an excuse that waits, who set the
 * mark and when, an approved excuse's decider, or a member's own check-in.
 * `null` for an unmarked member with nothing to say.
 */
export function takeAttendanceLine(
  row: AttendanceRosterRow,
  viewerId: string | null,
  now: Date,
): TakeAttendanceLine | null {
  const who = (id: string | null, name: string | null) =>
    id && id === viewerId ? "you" : name?.trim() || "an officer";
  const join = (...parts: (string | null)[]) =>
    parts.filter((part): part is string => !!part).join(" ");
  const status = row.status;
  const excuse = row.excuse;
  let line: TakeAttendanceLine | null = null;

  if (status === null) {
    if (excuse?.status === "PENDING") {
      line = {
        text: ["Asked to be excused", excuse.reason.trim() || null]
          .filter((part): part is string => !!part)
          .join(" · "),
        tone: "warn",
      };
    }
  } else if (status === "EXCUSED" && excuse?.status === "APPROVED") {
    line = {
      text: [
        "Excused",
        join(
          `Approved by ${who(excuse.decided_by, excuse.decided_by_name)}`,
          markedWhen(excuse.decided_at, now),
        ),
      ].join(" · "),
      tone: "muted",
    };
  } else if (row.marked_by) {
    line = {
      text: join(
        `Marked ${MARKED_AS[status]} by ${who(row.marked_by, row.marked_by_name)}`,
        markedWhen(row.marked_at, now),
      ),
      tone: "muted",
    };
  } else if (status === "ABSENT") {
    line = { text: "Counted absent", tone: "muted" };
  } else if (row.check_in_time) {
    line = {
      text: join("Checked in", markedWhen(row.check_in_time, now)),
      tone: "muted",
    };
  }

  if (!row.invited) {
    const gone = "No longer on this event's list";
    return { text: line ? `${gone} · ${line.text}` : gone, tone: "muted" };
  }
  return line;
}

/** One person on the list, as both apps draw them. */
export interface TakeAttendancePerson {
  userId: string;
  /** "You" for the viewer's own row (R3Attend). */
  name: string;
  /** The name to read aloud and search by, never "You". */
  fullName: string;
  /**
   * The member's place in the chapter's fraternal order (`fraternalRank`),
   * which leads the row; `null` for someone with no class (they come last,
   * A to Z), an alumnus, or any row in a chapter that keeps no classes.
   */
  place: number | null;
  avatarUrl: string | null;
  /** The held choice, or `null` (unmarked, or the sweep's absent). */
  mark: TakeAttendanceMark | null;
  /** The mark is their own check-in, which no organizer has set over. */
  checkedIn: boolean;
  line: TakeAttendanceLine | null;
  /**
   * The study time their mark gave, in minutes, or `null` when it gave none:
   * at most events, and here before a host has marked them (their own
   * check-in gives none).
   */
  minutes: number | null;
  /** "2 hours", for `minutes`. */
  length: string | null;
  /**
   * Whether a mark can be set: false for someone the event no longer
   * invites, whose standing mark can only be cleared (the spec's rule).
   */
  invited: boolean;
}

/**
 * The filter above the list: Everyone, or Not marked; at an event that counts
 * study hours, Everyone or Here.
 */
export type TakeAttendanceFilter = "everyone" | "not_marked" | "here";

export interface TakeAttendanceList {
  /** Everyone, in the roll call's order. Rows never reorder on a mark. */
  people: TakeAttendancePerson[];
  /**
   * Whether rows lead with their place: the chapter keeps classes and the
   * order's reads came back. Rows with no place then keep the column empty.
   */
  numbered: boolean;
  /** Not marked's count: no mark, or counted absent. */
  notMarked: number;
  /** Here's count at a study event: who a host has as here. */
  here: number;
  /** The ids Mark all here sends: invited, with no mark. */
  markAllIds: string[];
  /** "38 here · 1 late · 1 excused · 10 not marked". */
  tally: string;
  total: number;
}

function markOf(row: AttendanceRosterRow): TakeAttendanceMark | null {
  return row.status === "PRESENT" ||
    row.status === "LATE" ||
    row.status === "EXCUSED"
    ? row.status
    : null;
}

/** The tally line from the list as it now stands, a mark just made included. */
export function takeAttendanceTally(
  rows: readonly AttendanceRosterRow[],
): string {
  const count = (status: AttendanceRosterRow["status"]) =>
    rows.filter((row) => row.status === status).length;
  const words = TAKE_ATTENDANCE_WORDS.tally;
  const parts = [
    words.here(count("PRESENT")),
    count("LATE") > 0 ? words.late(count("LATE")) : null,
    count("EXCUSED") > 0 ? words.excused(count("EXCUSED")) : null,
    count(null) > 0 ? words.notMarked(count(null)) : null,
    count("ABSENT") > 0 ? words.absent(count("ABSENT")) : null,
  ];
  return parts.filter((part): part is string => !!part).join(" · ");
}

/**
 * The list (#6529): everyone in the roll call's order, one list, each with
 * their place from `ranks` (`null` reads unnumbered). A row the event no
 * longer invites shows only while it holds a mark, so it can be cleared.
 */
export function takeAttendanceList(
  roster: AttendanceRoster,
  compare: (a: AttendanceRosterRow, b: AttendanceRosterRow) => number,
  ranks: ReadonlyMap<string, number> | null,
  viewerId: string | null,
  now: Date,
): TakeAttendanceList {
  const rows = roster.rows
    // Someone the event no longer invites shows only while they hold a mark
    // that can be cleared (Here, Late, Excused): an ABSENT can't be.
    .filter((row) => row.invited || markOf(row) !== null)
    .slice()
    .sort(compare);
  const people = rows.map((row): TakeAttendancePerson => {
    const fullName = memberLabel(row.display_name, row.user_id);
    return {
      userId: row.user_id,
      name: row.user_id === viewerId ? TAKE_ATTENDANCE_WORDS.you : fullName,
      fullName,
      place: ranks?.get(row.user_id) ?? null,
      avatarUrl: row.avatar_url ?? null,
      mark: markOf(row),
      checkedIn:
        markOf(row) !== null && !row.marked_by && row.check_in_time !== null,
      line: takeAttendanceLine(row, viewerId, now),
      minutes: row.study_minutes,
      length:
        row.study_minutes === null ? null : durationWords(row.study_minutes),
      invited: row.invited,
    };
  });
  const unmarked = people.filter((person) => person.mark === null);
  return {
    people,
    numbered: ranks !== null,
    notMarked: unmarked.length,
    here: people.filter(studyMarkedHere).length,
    markAllIds: unmarked
      .filter((person) => person.invited)
      .map((person) => person.userId),
    tally: takeAttendanceTally(rows),
    total: people.length,
  };
}

/**
 * The rows the filter shows, in the list's order. Under Not marked, `kept`
 * holds who was marked during this visit while it was picked: they stay in
 * place, marked, until the filter is picked again, so a row never leaves
 * from under the thumb. Under Here, the same for who was taken off.
 */
export function takeAttendanceShown(
  list: Pick<TakeAttendanceList, "people">,
  filter: TakeAttendanceFilter,
  kept: ReadonlySet<string> = new Set(),
): TakeAttendancePerson[] {
  if (filter === "everyone") return list.people;
  return list.people.filter(
    (person) =>
      kept.has(person.userId) ||
      (filter === "here" ? studyMarkedHere(person) : person.mark === null),
  );
}

/**
 * Find a name or number (R15Calendar; #6529): everyone whose name holds what
 * was typed, or, when a number is typed ("12" or "#12"), whoever holds that
 * place; marked or not, in the roll call's order. `null` while nothing is
 * typed.
 */
export function findTakeAttendanceNames(
  list: Pick<TakeAttendanceList, "people">,
  query: string,
): TakeAttendancePerson[] | null {
  const trimmed = query.trim();
  const typed = foldForSearch(trimmed);
  if (!typed) return null;
  const digits = /^#?\s*(\d+)$/.exec(trimmed)?.[1];
  const place = digits === undefined ? null : Number(digits);
  return list.people.filter((person) =>
    place !== null
      ? person.place === place
      : foldForSearch(person.fullName).includes(typed),
  );
}

/**
 * The mark a tap sends: the chosen one, or `null` when it is the one that
 * stands (a tap on the held choice clears it, as the board says).
 */
export function nextMark(
  current: TakeAttendanceMark | null,
  tapped: TakeAttendanceMark,
): AttendanceMark {
  return current === tapped ? null : tapped;
}

export type TakeAttendancePage =
  | { status: "loading" }
  | { status: "gone" }
  | { status: "error"; error: unknown; retrying: boolean; retry: () => void }
  /** The viewer doesn't take this event's attendance, or it isn't open yet. */
  | { status: "closed"; event: EventDetail; reason: "not_yours" | "not_open" }
  | {
      status: "ready";
      event: EventDetail;
      /** "Take attendance" while it is on; "Edit attendance" after. */
      title: string;
      when: string | null;
      list: TakeAttendanceList;
      /** Everyone or Not marked. */
      filter: TakeAttendanceFilter;
      /** Picks the filter; picking it again lets marked rows leave Not marked. */
      setFilter: (filter: TakeAttendanceFilter) => void;
      /** The rows the filter shows ({@link takeAttendanceShown}). */
      shown: TakeAttendancePerson[];
      /** A tap on one of a row's three choices. */
      tap: (userId: string, mark: TakeAttendanceMark) => void;
      /** Set at an event that counts study hours, which draws its own rows. */
      study: StudyMarking | null;
      /** Gives someone study time (Here), or `null` to take it back. */
      give: (userId: string, minutes: number | null) => void;
      markAllHere: () => void;
      markingAll: boolean;
    };

type PendingMark = {
  token: number;
  change: Partial<AttendanceRosterRow>;
  /** The row as the server answered it, once its write succeeded. */
  done: Partial<AttendanceRosterRow> | null;
};

/**
 * The marks the organizer has made that the list may not show yet. Each
 * shows at once over the read; one that fails comes off (the row goes
 * back); one that succeeds stays until every write in flight has settled,
 * and is then written into the cache, so a refetch an earlier write started
 * never moves a row back under the thumb. The refetch the last write starts
 * (`useTakeAttendanceWrite`'s invalidation, which cancels any earlier one)
 * then has the final word.
 */
function usePendingMarks(eventId: string) {
  const queryClient = useQueryClient();
  const entries = useRef(new Map<string, PendingMark>());
  const inFlight = useRef(0);
  const nextToken = useRef(1);
  const [version, setVersion] = useState(0);
  const key = takeAttendanceKeys.roster(eventId);

  const settle = () => {
    inFlight.current -= 1;
    if (inFlight.current > 0) return;
    const done = [...entries.current].filter(([, entry]) => entry.done);
    if (done.length > 0) {
      queryClient.setQueryData<AttendanceRoster>(key, (old) =>
        old
          ? {
              ...old,
              rows: old.rows.map((row) => {
                const entry = entries.current.get(row.user_id);
                return entry?.done ? { ...row, ...entry.done } : row;
              }),
            }
          : old,
      );
    }
    for (const [userId] of done) entries.current.delete(userId);
  };

  return useMemo(
    () => ({
      over(roster: AttendanceRoster): AttendanceRoster {
        if (entries.current.size === 0) return roster;
        return {
          ...roster,
          rows: roster.rows.map((row) => {
            const entry = entries.current.get(row.user_id);
            return entry ? { ...row, ...(entry.done ?? entry.change) } : row;
          }),
        };
      },
      start(userIds: readonly string[], change: Partial<AttendanceRosterRow>) {
        const token = nextToken.current++;
        for (const userId of userIds) {
          entries.current.set(userId, { token, change, done: null });
        }
        inFlight.current += 1;
        setVersion((value) => value + 1);
        return token;
      },
      succeed(
        token: number,
        rows: ReadonlyMap<string, Partial<AttendanceRosterRow>>,
      ) {
        for (const [userId, entry] of entries.current) {
          if (entry.token !== token) continue;
          const row = rows.get(userId);
          if (row) entry.done = row;
          else entries.current.delete(userId);
        }
        settle();
        setVersion((value) => value + 1);
      },
      fail(token: number) {
        for (const [userId, entry] of entries.current) {
          if (entry.token === token) entries.current.delete(userId);
        }
        settle();
        setVersion((value) => value + 1);
      },
    }),
    // A new object each time the marks change, so what reads it re-derives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, eventId],
  );
}

/**
 * What the Take / Edit attendance screen draws for one event, and its two
 * writes. `report` shows a line in the app's own toast: a refused or failed
 * mark (after the row goes back), and what Mark all here left as it was.
 */
export function useTakeAttendancePage(
  eventId: string,
  report: Tell,
): TakeAttendancePage {
  const page = useEventPage(eventId);
  const viewerId = useViewerUserId();
  const permissions = useMyPermissions();
  const now = new Date(useNow());
  const open =
    page.status === "ready" &&
    page.canTakeAttendance &&
    page.phase !== "upcoming";
  // The page's own read (`useEventPage` reads it under the same rule), so
  // this is one request, kept in one cache entry.
  const roster = useAttendanceRoster(eventId, { enabled: open });
  const members = useMembers({ enabled: open });
  const classes = usePledgeClasses({ enabled: open });
  const setMark = useSetAttendanceMark();
  const markAll = useMarkAllHere();
  const marks = usePendingMarks(eventId);
  const [markingAll, setMarkingAll] = useState(false);
  const [filter, pickFilter] = useState<TakeAttendanceFilter>("everyone");
  // Who was marked under Not marked during this visit, kept in place until
  // the filter is picked again.
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());

  // Who owes hours the week this event is in, for a host who manages them.
  const studyMinutes = roster.data?.study_minutes ?? null;
  const seesOwed =
    studyMinutes !== null && canManageStudyHours(permissions.data?.permissions);
  const eventWeek =
    page.status === "ready"
      ? thisStudyWeek(new Date(page.event.start_time))
      : "";
  const owed = useStudyHoursWeek(eventWeek, { enabled: seesOwed });
  // Known before the list draws, so nobody moves into the group above.
  const owedSettled =
    studyMinutes === null ||
    ((permissions.data !== undefined || permissions.isError) &&
      (!seesOwed || owed.data !== undefined || owed.isError));
  // Drawn as one list because that read failed, it stays one list, though a
  // mark reads it again: the rows would regroup under the thumb.
  const [oneList, setOneList] = useState(false);
  if (seesOwed && owed.isError && !owed.data && !oneList) setOneList(true);

  const orderSettled =
    (members.data !== undefined || members.isError) &&
    (classes.data !== undefined || classes.isError);
  const compare = useMemo(
    () =>
      rollCallComparator(
        (members.data as FraternalRankMember[] | undefined) ?? null,
        (classes.data as { id: string }[] | undefined) ?? null,
      ),
    [members.data, classes.data],
  );
  // Each active's place, which leads their row: only where the roll call
  // reads in fraternal order (both reads back, and the chapter keeps classes).
  const ranks = useMemo(() => {
    const memberList = members.data as FraternalRankMember[] | undefined;
    const classList = classes.data as { id: string }[] | undefined;
    return memberList && classList && usesFraternalOrder(classList)
      ? fraternalRank(memberList, classList)
      : null;
  }, [members.data, classes.data]);
  // The list as the organizer has marked it: the read, with the marks still
  // on their way laid over it, so a refetch an earlier mark started can't
  // put back a row a later tap moved.
  const shown = useMemo(
    () => (roster.data ? marks.over(roster.data) : null),
    [roster.data, marks],
  );
  const minute = Math.floor(now.getTime() / 60_000);
  const list = useMemo(
    () =>
      shown
        ? takeAttendanceList(shown, compare, ranks, viewerId, new Date(now))
        : null,
    // The lines' "just now" moves with the minute, not every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, compare, ranks, viewerId, minute],
  );

  if (page.status === "loading") return { status: "loading" };
  if (page.status === "gone") return { status: "gone" };
  if (page.status === "error") return page;
  if (!open) {
    return {
      status: "closed",
      event: page.event,
      reason: page.canTakeAttendance ? "not_open" : "not_yours",
    };
  }
  if (!roster.data || !shown) {
    if (roster.isError) {
      return {
        status: "error",
        error: roster.error,
        retrying: roster.isFetching,
        retry: () => void roster.refetch(),
      };
    }
    return { status: "loading" };
  }
  // The order waits for its reads (they are the Directory's, usually kept),
  // so the list never reshuffles under a thumb; a failed one reads by name.
  if (!orderSettled || !owedSettled || !list) return { status: "loading" };

  const send = (
    userId: string,
    status: AttendanceMark,
    minutes: number | null,
  ) => {
    const current = shown.rows.find((row) => row.user_id === userId);
    // Someone the event no longer invites can only be cleared.
    if (!current || (!current.invited && status !== null)) return;
    const change: Partial<AttendanceRosterRow> =
      status === null
        ? {
            status: null,
            marked_by: null,
            marked_by_name: null,
            marked_at: null,
            study_minutes: null,
          }
        : {
            status,
            marked_by: viewerId,
            marked_by_name: null,
            marked_at: new Date().toISOString(),
            study_minutes: minutes,
          };
    if (filter !== "everyone" && !kept.has(userId)) {
      setKept(new Set([...kept, userId]));
    }
    const token = marks.start([userId], change);
    // `mutateAsync`, not `mutate`'s own callbacks: those run only for the
    // latest call, so a tap that fails after a later one would never go back.
    setMark
      .mutateAsync({ eventId, userId, status, minutes })
      .then((row) => marks.succeed(token, new Map([[userId, row]])))
      .catch((error: unknown) => {
        marks.fail(token);
        report(
          takeAttendanceRefusal(error) ?? TAKE_ATTENDANCE_WORDS.markFailed,
          "failed",
        );
      });
  };

  const tap = (userId: string, tapped: TakeAttendanceMark) => {
    const current = shown.rows.find((row) => row.user_id === userId);
    if (current) send(userId, nextMark(markOf(current), tapped), null);
  };

  const markAllHere = () => {
    // Unlike a tap, Mark all here empties Not marked: nobody is left to mark.
    const userIds = list.markAllIds;
    if (userIds.length === 0 || markingAll) return;
    const change: Partial<AttendanceRosterRow> = {
      status: "PRESENT",
      marked_by: viewerId,
      marked_by_name: null,
      marked_at: new Date().toISOString(),
    };
    const token = marks.start(userIds, change);
    setMarkingAll(true);
    markAll
      .mutateAsync({ eventId, userIds })
      .then((result) => {
        // Only who it marked keeps the Here; the rest are as the server has
        // them, which the refetch after it reads.
        marks.succeed(token, new Map(result.marked.map((id) => [id, change])));
        const left = [
          result.already_marked > 0
            ? TAKE_ATTENDANCE_WORDS.alreadyMarked(result.already_marked)
            : null,
          result.not_invited > 0
            ? TAKE_ATTENDANCE_WORDS.notInvited(result.not_invited)
            : null,
        ].filter((part): part is string => !!part);
        if (left.length > 0) report(left.join(" · "));
      })
      .catch((error: unknown) => {
        marks.fail(token);
        report(
          takeAttendanceRefusal(error) ?? TAKE_ATTENDANCE_WORDS.markAllFailed,
          "failed",
        );
      })
      .finally(() => setMarkingAll(false));
  };

  return {
    status: "ready",
    event: page.event,
    title:
      page.phase === "past" || shown.closed
        ? TAKE_ATTENDANCE_WORDS.edit
        : TAKE_ATTENDANCE_WORDS.take,
    when: page.when,
    list,
    filter,
    setFilter: (next) => {
      pickFilter(next);
      setKept(new Set());
    },
    shown: takeAttendanceShown(list, filter, kept),
    tap,
    study:
      studyMinutes === null
        ? null
        : studyMarking(
            studyMinutes,
            (seesOwed && !oneList && owed.data) || null,
            eventWeek === thisStudyWeek(now),
            now,
          ),
    give: (userId, minutes) => {
      if (minutes === null) return send(userId, null, null);
      // How long someone was here doesn't say they came on time.
      const late = shown.rows.some(
        (row) => row.user_id === userId && row.status === "LATE",
      );
      send(userId, late ? "LATE" : "PRESENT", minutes);
    },
    markAllHere,
    markingAll,
  };
}

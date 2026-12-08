"use client";

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { dayDelta, formatClockShort } from "@repo/formatting";
import { memberLabel } from "./display-names";
import {
  EVENT_PAGE_WORDS,
  useEventPage,
  type EventDetail,
} from "./event-page";
import {
  fraternalOrderComparator,
  usesFraternalOrder,
  type FraternalOrderMember,
} from "./fraternal-order";
import { useMembers } from "./use-members";
import { useNow } from "./use-now";
import { usePledgeClasses } from "./use-pledge-classes";
import {
  takeAttendanceKeys,
  takeAttendanceRefusal,
  useAttendanceRoster,
  useMarkAllHere,
  useSetAttendanceMark,
  type AttendanceMark,
  type AttendanceRoster,
  type AttendanceRosterRow,
} from "./use-take-attendance";
import { useViewerUserId } from "./use-user";

/**
 * Take / Edit attendance in the new look (cutover 3A7, #7006; boards
 * R3Attend, R3Phones' fourth phone, R15Calendar's "finding a name";
 * `spec/behavior/events.md` § Take attendance). Both apps draw what
 * {@link useTakeAttendancePage} answers, in the same order and the same
 * words ({@link TAKE_ATTENDANCE_WORDS}): web at `/events?event=<id>&attend=1`
 * (`apps/web/frapp/events/take-attendance.tsx`), the phone at
 * `/x/attendance?id=<id>` (`apps/mobile/frapp/events/take-attendance.tsx`).
 *
 * The list is the roster read (`useAttendanceRoster`), in the chapter's
 * fraternal order when it keeps one (#6526): class, then number, members
 * with no number last by name, as the Directory sorts
 * (`fraternal-order.ts`). A chapter with none reads by name.
 *
 * A mark shows at once (roll call is a tap per person) and goes back if the
 * server refuses it; the write's own invalidation then re-reads what stands.
 */

/** How many rows each group shows before "Show all N" (R3Attend). */
export const TAKE_ATTENDANCE_SHOWN = 4;

/** The three marks an organizer gives, in the row's order. */
export const TAKE_ATTENDANCE_MARKS = ["PRESENT", "LATE", "EXCUSED"] as const;
export type TakeAttendanceMark = (typeof TAKE_ATTENDANCE_MARKS)[number];

export const TAKE_ATTENDANCE_WORDS = {
  take: EVENT_PAGE_WORDS.takeAttendance,
  edit: EVENT_PAGE_WORDS.editAttendance,
  done: "Done",
  loading: "Loading the list",
  cantLoad: "Couldn't load who's on this event",
  find: "Find a name",
  notMarked: "Not marked",
  marked: "Marked",
  markAll: (count: number) => `Mark all ${count} here`,
  showAll: (count: number) => `Show all ${count}`,
  showFewer: "Show fewer",
  /** Find a name's heading: "3 names of 50". */
  matches: (count: number, of: number) =>
    `${count} ${count === 1 ? "name" : "names"} of ${of}`,
  noMatches: "No one by that name.",
  nobody: "Nobody is on this event's list yet.",
  allMarked: "Everyone is marked.",
  noneMarked: "Nobody is marked yet.",
  /** Why the screen has no list (`status: "closed"`). */
  closed: {
    not_yours:
      "Only whoever made this event, or an officer who can edit events, takes its attendance.",
    not_open: "Attendance opens when check-in does.",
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
  markFailed: "Couldn't save that mark. Try again.",
  markAllFailed: "Couldn't mark everyone here. Try again.",
  alreadyMarked: (count: number) =>
    `${count} already had a mark, so kept it`,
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
  avatarUrl: string | null;
  /** The held choice, or `null` (unmarked, or the sweep's absent). */
  mark: TakeAttendanceMark | null;
  line: TakeAttendanceLine | null;
  /**
   * Whether a mark can be set: false for someone the event no longer
   * invites, whose standing mark can only be cleared (the spec's rule).
   */
  invited: boolean;
}

export interface TakeAttendanceGroups {
  notMarked: TakeAttendancePerson[];
  marked: TakeAttendancePerson[];
  /** The ids Mark all here sends: invited, with no mark. */
  markAllIds: string[];
  /** "38 here · 1 late · 1 excused · 10 not marked". */
  tally: string;
  total: number;
  /** Everyone's id in the roll call's order, for Find a name. */
  order: string[];
}

function markOf(row: AttendanceRosterRow): TakeAttendanceMark | null {
  return row.status === "PRESENT" ||
    row.status === "LATE" ||
    row.status === "EXCUSED"
    ? row.status
    : null;
}

/**
 * The roll call's order (#6526): the chapter's fraternal order when it keeps
 * one, from the member list and the classes; otherwise by name. A member
 * the member list doesn't hold (they left) has no class or number, so they
 * sort with the unnumbered, by name.
 */
export function rollCallComparator(
  members: readonly (FraternalOrderMember & { user_id?: string | null })[] |
    null,
  classes: readonly { id: string }[] | null,
): (a: AttendanceRosterRow, b: AttendanceRosterRow) => number {
  const byName = (a: AttendanceRosterRow, b: AttendanceRosterRow) =>
    memberLabel(a.display_name, a.user_id).localeCompare(
      memberLabel(b.display_name, b.user_id),
      undefined,
      { sensitivity: "base" },
    );
  if (!members || !classes || !usesFraternalOrder(classes, members)) {
    return byName;
  }
  const byId = new Map(
    members
      .filter((member) => !!member.user_id)
      .map((member) => [member.user_id!, member]),
  );
  const compare = fraternalOrderComparator(classes);
  const asMember = (row: AttendanceRosterRow): FraternalOrderMember => {
    const member = byId.get(row.user_id);
    return {
      pledge_class_id: member?.pledge_class_id ?? null,
      order_number: member?.order_number ?? null,
      display_name: row.display_name,
      user_id: row.user_id,
    };
  };
  return (a, b) => compare(asMember(a), asMember(b));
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
 * The list in two groups (R3Attend): Not marked (no mark, or counted
 * absent) and Marked (Here, Late or Excused), each in the roll call's
 * order. A row the event no longer invites shows only while it holds a
 * mark, so it can be cleared.
 */
export function takeAttendanceGroups(
  roster: AttendanceRoster,
  compare: (a: AttendanceRosterRow, b: AttendanceRosterRow) => number,
  viewerId: string | null,
  now: Date,
): TakeAttendanceGroups {
  const rows = roster.rows
    .filter((row) => row.invited || row.status !== null)
    .slice()
    .sort(compare);
  const people = rows.map((row): TakeAttendancePerson => {
    const fullName = memberLabel(row.display_name, row.user_id);
    return {
      userId: row.user_id,
      name: row.user_id === viewerId ? TAKE_ATTENDANCE_WORDS.you : fullName,
      fullName,
      avatarUrl: row.avatar_url ?? null,
      mark: markOf(row),
      line: takeAttendanceLine(row, viewerId, now),
      invited: row.invited,
    };
  });
  const notMarked = people.filter((person) => person.mark === null);
  return {
    notMarked,
    marked: people.filter((person) => person.mark !== null),
    markAllIds: notMarked
      .filter((person) => person.invited)
      .map((person) => person.userId),
    tally: takeAttendanceTally(rows),
    total: people.length,
    order: people.map((person) => person.userId),
  };
}

/** Folds case and accents, so "jose" finds "José". */
function folded(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();
}

/**
 * Find a name (R15Calendar): one list of everyone whose name holds what was
 * typed, marked or not, in the roll call's order. `null` while nothing is
 * typed.
 */
export function findTakeAttendanceNames(
  groups: Pick<TakeAttendanceGroups, "notMarked" | "marked" | "order">,
  query: string,
): TakeAttendancePerson[] | null {
  const typed = folded(query.trim());
  if (!typed) return null;
  const rank = new Map(groups.order.map((id, index) => [id, index]));
  return [...groups.notMarked, ...groups.marked]
    .filter((person) => folded(person.fullName).includes(typed))
    .sort(
      (a, b) => (rank.get(a.userId) ?? 0) - (rank.get(b.userId) ?? 0),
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
      groups: TakeAttendanceGroups;
      /** A tap on one of a row's three choices. */
      tap: (userId: string, mark: TakeAttendanceMark) => void;
      markAllHere: () => void;
      markingAll: boolean;
    };

/**
 * What the Take / Edit attendance screen draws for one event, and its two
 * writes. `report` shows a line in the app's own toast: a refused or failed
 * mark (after the row goes back), and what Mark all here left as it was.
 */
export function useTakeAttendancePage(
  eventId: string,
  report: (line: string) => void,
): TakeAttendancePage {
  const page = useEventPage(eventId);
  const queryClient = useQueryClient();
  const viewerId = useViewerUserId();
  const now = new Date(useNow());
  const open =
    page.status === "ready" && page.canTakeAttendance && page.phase !== "upcoming";
  // The page's own read (`useEventPage` reads it under the same rule), so
  // this is one request, kept in one cache entry.
  const roster = useAttendanceRoster(eventId, { enabled: open });
  const members = useMembers({ enabled: open });
  const classes = usePledgeClasses({ enabled: open });
  const setMark = useSetAttendanceMark();
  const markAll = useMarkAllHere();

  const orderSettled =
    (members.data !== undefined || members.isError) &&
    (classes.data !== undefined || classes.isError);
  const compare = useMemo(
    () =>
      rollCallComparator(
        (members.data as FraternalOrderMember[] | undefined) ?? null,
        (classes.data as { id: string }[] | undefined) ?? null,
      ),
    [members.data, classes.data],
  );
  const minute = Math.floor(now.getTime() / 60_000);
  const groups = useMemo(
    () =>
      roster.data
        ? takeAttendanceGroups(roster.data, compare, viewerId, new Date(now))
        : null,
    // The lines' "just now" moves with the minute, not every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roster.data, compare, viewerId, minute],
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
  if (!roster.data) {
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
  if (!orderSettled || !groups) return { status: "loading" };

  const key = takeAttendanceKeys.roster(eventId);
  const patchRow = (
    userId: string,
    change: Partial<AttendanceRosterRow>,
  ) =>
    queryClient.setQueryData<AttendanceRoster>(key, (old) =>
      old
        ? {
            ...old,
            rows: old.rows.map((row) =>
              row.user_id === userId ? { ...row, ...change } : row,
            ),
          }
        : old,
    );

  const tap = (userId: string, tapped: TakeAttendanceMark) => {
    const before = queryClient
      .getQueryData<AttendanceRoster>(key)
      ?.rows.find((row) => row.user_id === userId);
    if (!before) return;
    const status = nextMark(markOf(before), tapped);
    // Someone the event no longer invites can only be cleared.
    if (!before.invited && status !== null) return;
    void queryClient.cancelQueries({ queryKey: key });
    patchRow(
      userId,
      status === null
        ? { status: null, marked_by: null, marked_by_name: null, marked_at: null }
        : {
            status,
            marked_by: viewerId,
            marked_by_name: null,
            marked_at: new Date().toISOString(),
          },
    );
    setMark.mutate(
      { eventId, userId, status },
      {
        onSuccess: (row) => patchRow(userId, row),
        onError: (error) => {
          patchRow(userId, {
            status: before.status,
            marked_by: before.marked_by,
            marked_by_name: before.marked_by_name,
            marked_at: before.marked_at,
          });
          report(
            takeAttendanceRefusal(error) ?? TAKE_ATTENDANCE_WORDS.markFailed,
          );
        },
      },
    );
  };

  const markAllHere = () => {
    const userIds = groups.markAllIds;
    if (userIds.length === 0 || markAll.isPending) return;
    const before = new Map(
      (queryClient.getQueryData<AttendanceRoster>(key)?.rows ?? [])
        .filter((row) => userIds.includes(row.user_id))
        .map((row) => [row.user_id, row]),
    );
    void queryClient.cancelQueries({ queryKey: key });
    const markedAt = new Date().toISOString();
    for (const userId of userIds) {
      patchRow(userId, {
        status: "PRESENT",
        marked_by: viewerId,
        marked_by_name: null,
        marked_at: markedAt,
      });
    }
    markAll.mutate(
      { eventId, userIds },
      {
        onSuccess: (result) => {
          const left = [
            result.already_marked > 0
              ? TAKE_ATTENDANCE_WORDS.alreadyMarked(result.already_marked)
              : null,
            result.not_invited > 0
              ? TAKE_ATTENDANCE_WORDS.notInvited(result.not_invited)
              : null,
          ].filter((part): part is string => !!part);
          if (left.length > 0) report(left.join(" · "));
        },
        onError: (error) => {
          for (const [userId, row] of before) {
            patchRow(userId, {
              status: row.status,
              marked_by: row.marked_by,
              marked_by_name: row.marked_by_name,
              marked_at: row.marked_at,
            });
          }
          report(
            takeAttendanceRefusal(error) ?? TAKE_ATTENDANCE_WORDS.markAllFailed,
          );
        },
      },
    );
  };

  return {
    status: "ready",
    event: page.event,
    title:
      page.phase === "past" || roster.data.closed
        ? TAKE_ATTENDANCE_WORDS.edit
        : TAKE_ATTENDANCE_WORDS.take,
    when: page.when,
    groups,
    tap,
    markAllHere,
    markingAll: markAll.isPending,
  };
}

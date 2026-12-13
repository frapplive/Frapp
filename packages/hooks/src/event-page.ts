"use client";

import { useMemo } from "react";
import { statusOf } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk";
import {
  dayDelta,
  formatActedLabel,
  formatClockShort,
  formatEventDayTime,
  formatPoints,
  formatSentLabel,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import {
  can,
  EVENT_PAGE_COPY,
  eventPagePhase,
  eventTiming,
  type EventAttendanceFields,
  type EventPagePhase,
  type EventTimingFields,
  DEFAULT_POINT_WORDS,
  type PointWords,
} from "@repo/validation";
import { rosterRowCame } from "./event-roster";
import {
  rollCallComparator,
  type FraternalOrderMember,
} from "./fraternal-order";
import { seriesCadenceOf, type SeriesEventLike } from "./event-series";
import { memberLabel } from "./display-names";
import { selectOwnAttendance, useMyAttendance } from "./use-attendance";
import {
  canDecideExcuse,
  myExcuseView,
  sortExcusesForReview,
  useEventExcuses,
  useMyEventExcuse,
  useRequiredOfViewer,
  type EventExcuseStatus,
  type MyExcuseView,
} from "./use-event-excuses";
import { useEventInvitees } from "./use-event-invitees";
import { useEventTypes } from "./use-event-types";
import { useEvent, useEvents } from "./use-events";
import { useMemberDisplayNames, useMembers } from "./use-members";
import { useNow } from "./use-now";
import { usePledgeClasses } from "./use-pledge-classes";
import { useAttendanceRoster } from "./use-take-attendance";
import { useMyPermissions, useViewerUserId } from "./use-user";
import { usePointWords } from "./use-point-words";

/**
 * The event page in the new look (cutover 3A6, #7005; boards R3Event,
 * R3EventPast, R3Phones, R15Calendar's "Ask to be excused"): one page per
 * event with every action on it, on web (`apps/web/frapp/events/`) and the
 * phone (`apps/mobile/frapp/events/`). Both apps draw what {@link
 * useEventPage} answers, in the same order and the same words
 * ({@link EVENT_PAGE_WORDS}), so they can't drift.
 *
 * Who may take attendance and decide excuses is the event read's
 * `can_take_attendance` and `can_decide_excuses` (#7000), the server's own
 * rule; nothing here copies it. Edit is `events:update`, as the server's.
 */

export type EventDetail = components["schemas"]["EventDetailResponseDto"];

export const EVENT_PAGE_WORDS = {
  back: "Calendar",
  edit: "Edit",
  loading: "Loading the event",
  cantLoad: "Couldn't load this event",
  gone: "This event isn't available. It may have been deleted, or it isn't for you.",
  happeningNow: "Happening now",
  /** The one white button for whoever takes attendance (R3Phones, R7Phones). */
  takeAttendance: "Take attendance",
  editAttendance: "Edit attendance",
  here: (here: number, of: number) => `${here} of ${of} here`,
  came: EVENT_PAGE_COPY.came,
  until: (end: string) => `Until ${end}`,
  excused: (count: number) => `${count} excused`,
  /** The member's own line while the event is on. */
  ownMark: {
    none: "You are not marked here yet",
    PRESENT: "You're marked here",
    LATE: "You're marked late",
    EXCUSED: "You're excused",
    ABSENT: "You're marked absent",
  },
  excuses: "Excuses",
  toDecide: (count: number) => `${count} to decide`,
  approve: "Approve",
  decline: "Decline",
  approvedBy: (name: string) => `Approved by ${name}`,
  declinedBy: (name: string) => `Declined by ${name}`,
  you: "you",
  decideFailed: "Couldn't save that. Try again.",
  people: "People",
  required: (count: number) => `${count} required`,
  whosComing: "Who's coming",
  nobodyYet: "Nobody is on this event's list yet.",
  peopleViews: "Who to show",
  all: EVENT_PAGE_COPY.filterAll,
  /** The switch's Here and Not here; after the event, Came and Didn't come. */
  hereFilter: (phase: EventPagePhase) =>
    phase === "past" ? EVENT_PAGE_COPY.filterHere(phase) : "Here",
  notHereFilter: EVENT_PAGE_COPY.filterNotHere,
  nobodyHere: "Nobody here.",
  showAll: EVENT_PAGE_COPY.showAll,
  showFewer: EVENT_PAGE_COPY.showFewer,
  peopleCount: EVENT_PAGE_COPY.people,
  peopleFailed: "Couldn't load who's on this event",
  /** Asking to be excused (R15Calendar). */
  ask: "Ask to be excused",
  askEdit: "Change your excuse",
  askPlaceholder: "Why can't you make it?",
  askUnmet: "Say why first",
  send: "Send",
  save: "Save",
  sendFailed: "Couldn't send that. Try again.",
  mine: {
    PENDING: "You asked to be excused",
    APPROVED: "You're excused",
    DECLINED: "Your excuse wasn't accepted",
  } satisfies Record<EventExcuseStatus, string>,
  waitingOn: (name: string | null) =>
    name ? `Waiting on ${name}` : "Waiting on the officers",
  editExcuse: "Edit",
  withdraw: "Withdraw",
  withdrawFailed: "Couldn't withdraw it. Try again.",
} as const;

/**
 * "Today, Sunday, December 6 · 6:48 – 7:48 PM" (R3Event): the event's full
 * date (`formatEventDayTime`), with Today or Tomorrow before it when it is.
 */
export function eventPageWhen(
  event: Parameters<typeof formatEventDayTime>[0],
  now: Date,
): string | null {
  const when = formatEventDayTime(event, now);
  if (!when) return null;
  // A dated event (all day, time to be decided) is its days, never the
  // saver's midnight its `start_time` holds.
  const start =
    eventTiming(event) === "timed"
      ? typeof event.start_time === "string"
        ? new Date(event.start_time)
        : null
      : event.start_date
        ? parseBareDateLocalNoon(event.start_date)
        : null;
  if (!start || Number.isNaN(start.getTime())) return when;
  const days = dayDelta(now, start);
  if (days === 0) return `Today, ${when}`;
  if (days === 1) return `Tomorrow, ${when}`;
  return when;
}

/**
 * The quiet line under the when: where, how often, the points, and once it
 * has happened how many came. "Third Floor Lounge · Every Sunday · 10
 * points · 9 of 11 came". `null` when there is nothing to say.
 */
export function eventPageMeta(
  parts: {
    location?: string | null;
    cadence?: string | null;
    points?: number | null;
    came?: string | null;
  },
  words: PointWords = DEFAULT_POINT_WORDS,
): string | null {
  const line = [
    parts.location?.trim() || null,
    parts.cadence ?? null,
    parts.points && parts.points > 0 ? formatPoints(parts.points, words) : null,
    parts.came ?? null,
  ].filter((part): part is string => !!part);
  return line.length > 0 ? line.join(" · ") : null;
}

export type EventPeopleFilter = "all" | "here" | "not_here";

/** One person on the People list. */
export interface EventPagePerson {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** Here or Late, on the organizer's list; always false on Who's coming. */
  came: boolean;
  /** Came, but late: a kind of `came`, on the organizer's list only. */
  late: boolean;
  excused: boolean;
}

/**
 * The organizer's People list by its switch (R3Event): All, Here (came, late
 * included), and Not here (everyone else but the excused, who are neither).
 */
export function filterEventPeople(
  people: readonly EventPagePerson[],
  filter: EventPeopleFilter,
): EventPagePerson[] {
  if (filter === "here") return people.filter((person) => person.came);
  if (filter === "not_here") {
    return people.filter((person) => !person.came && !person.excused);
  }
  return [...people];
}

/** One excuse on the organizer's list. */
export interface EventPageExcuse {
  userId: string;
  name: string;
  status: EventExcuseStatus;
  /** "Away for a family event · Sent Friday at 3:20 PM". */
  meta: string;
  /** Approve and Decline are offered (`canDecideExcuse`). */
  decidable: boolean;
}

/** The member's own excuse, as its card says it. */
export type EventPageMyExcuse =
  | { kind: "none" }
  | { kind: "offer" }
  | {
      kind: "sent";
      status: EventExcuseStatus;
      title: string;
      reason: string;
      /** "Sent today at 2:10 PM · Waiting on Tess Vaughn". */
      meta: string | null;
      /** A declined one's "You're still expected at this event." */
      detail: string | null;
      canEdit: boolean;
      canWithdraw: boolean;
    };

export type EventPage =
  | { status: "loading" }
  | { status: "gone" }
  | {
      status: "error";
      error: unknown;
      retrying: boolean;
      retry: () => void;
    }
  | {
      status: "ready";
      event: EventDetail;
      phase: EventPagePhase;
      /** The event type's name and colour key, when it has one. */
      type: { name: string; color: string | null } | null;
      /** The event requires the viewer: the head's Required chip. */
      required: boolean;
      when: string | null;
      meta: string | null;
      /** "Chapter · Sunday, December 13 · 6:45 – 7:45 PM", the ask's subtitle. */
      askSubtitle: string;
      canEdit: boolean;
      canTakeAttendance: boolean;
      /**
       * The attendance button's words once check-in opens, for whoever takes
       * it: Take attendance while it is on, Edit attendance after (3A7,
       * #7006). `null` for anyone else, and before it opens.
       */
      attendanceAction: string | null;
      /** After it, for whoever takes it: "9 of 11 came", beside Edit attendance. */
      cameLine: string | null;
      /** The phase card: live for everyone; `null` before and after. */
      live: {
        /** "38 of 50 here" (organizer), or the member's own line. */
        title: string;
        /** "Until 7:48 PM · 1 excused". */
        detail: string;
      } | null;
      excuses: { rows: EventPageExcuse[]; toDecide: number } | null;
      myExcuse: EventPageMyExcuse;
      /**
       * The organizer's People once check-in opens (from the roster), or
       * Who's coming for everyone else. `null` while it loads.
       */
      people: {
        kind: "roster" | "invitees";
        rows: EventPagePerson[];
        /** "50 required", or "12 people". */
        count: string;
      } | null;
      /**
       * The list behind People couldn't be read (offline with nothing kept,
       * or the server failed): say so, with a retry, rather than load forever.
       */
      peopleFailed: { retry: () => void; retrying: boolean } | null;
    };

/** The organizer's excuse row's meta: the reason, then where it stands. */
function excuseMeta(
  excuse: {
    reason: string;
    status: EventExcuseStatus;
    created_at: string;
    decided_at?: string | null;
    decided_by?: string | null;
  },
  deciderName: string | null,
  now: Date,
): string {
  const when =
    excuse.status === "PENDING"
      ? formatSentLabel(excuse.created_at, now)
      : formatActedLabel(
          excuse.status === "APPROVED"
            ? EVENT_PAGE_WORDS.approvedBy(deciderName ?? "an officer")
            : EVENT_PAGE_WORDS.declinedBy(deciderName ?? "an officer"),
          excuse.decided_at,
          now,
        );
  return [excuse.reason.trim() || null, when]
    .filter((part): part is string => !!part)
    .join(" · ");
}

/**
 * The member's excuse card from {@link myExcuseView}'s answer, in the
 * board's words (R3Phones, the first phone).
 */
export function myExcuseCard(
  view: MyExcuseView,
  sent: { created_at: string; decided_at?: string | null } | null,
  receiverName: string | null,
  now: Date,
): EventPageMyExcuse {
  if (view.kind !== "sent") return view;
  let meta: string | null = null;
  if (view.status === "PENDING" && sent) {
    meta = [
      formatSentLabel(sent.created_at, now),
      EVENT_PAGE_WORDS.waitingOn(receiverName),
    ]
      .filter((part): part is string => !!part)
      .join(" · ");
  } else if (view.status === "APPROVED" && sent?.decided_at) {
    meta = formatActedLabel("Approved", sent.decided_at, now);
  }
  return {
    kind: "sent",
    status: view.status,
    title: EVENT_PAGE_WORDS.mine[view.status],
    reason: view.reason,
    meta,
    detail: view.detail,
    canEdit: view.canEdit,
    canWithdraw: view.canWithdraw,
  };
}

/** The organizer's live line: "38 of 50 here", "Until 7:48 PM · 1 excused". */
export function eventLiveLines(
  people: readonly EventPagePerson[],
  end: unknown,
): { title: string; detail: string } {
  const came = people.filter((person) => person.came).length;
  const excused = people.filter((person) => person.excused).length;
  return {
    title: EVENT_PAGE_WORDS.here(came, people.length),
    detail: liveDetail(end, excused),
  };
}

function liveDetail(end: unknown, excused: number): string {
  const until =
    typeof end === "string" && end
      ? EVENT_PAGE_WORDS.until(formatClockShort(end))
      : null;
  return [until, excused > 0 ? EVENT_PAGE_WORDS.excused(excused) : null]
    .filter((part): part is string => !!part)
    .join(" · ");
}

/**
 * Everything the event page draws for one event and this viewer, from the
 * reads it needs: the event, its type, its series (for "Every Sunday"), the
 * viewer's permissions, and by role either the roster and the excuses
 * (`can_take_attendance`, `can_decide_excuses`) or the viewer's own mark and
 * excuse. The writes are the excuse and attendance hooks', called by the
 * page.
 */
export function useEventPage(eventId: string): EventPage {
  const words = usePointWords();
  const now = new Date(useNow());
  const read = useEvent(eventId);
  const event = read.data as EventDetail | undefined;
  const types = useEventTypes({ enabled: !!event?.event_type_id });
  const series = useEvents({
    enabled: !!event?.recurrence_rule || !!event?.parent_event_id,
  });
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const viewerId = useViewerUserId();
  const requiredOf = useRequiredOfViewer();
  const { nameFor } = useMemberDisplayNames();

  const phase: EventPagePhase = event
    ? eventPagePhase(
        event.start_time,
        event.end_time,
        event.check_in_opens_minutes,
        now.getTime(),
        event as unknown as EventTimingFields,
      )
    : "upcoming";
  const takes = !!event?.can_take_attendance;
  const decides = !!event?.can_decide_excuses;
  const showsRoster = takes && phase !== "upcoming";

  const roster = useAttendanceRoster(eventId, { enabled: showsRoster });
  const excuses = useEventExcuses(eventId, { enabled: decides });
  const required = event
    ? requiredOf(event as unknown as EventAttendanceFields)
    : false;
  // The viewer's own excuse and mark, an organizer's too: one the event
  // requires asks the officers like anyone (never themselves).
  const mine = useMyEventExcuse(eventId, { enabled: !!event });
  const own = useMyAttendance(eventId, { enabled: !!event });
  const members = useMembers();
  // The People list reads in the roll call's order whichever list it is.
  const classes = usePledgeClasses({ enabled: !!event });
  const invitees = useEventInvitees(
    (event ?? {}) as unknown as EventAttendanceFields,
  );

  // Both People lists in the roll call's order, as Take attendance reads it
  // (#6526, #6529): the chapter's fraternal order, or by name without one.
  const compare = useMemo(
    () =>
      rollCallComparator(
        (members.data as FraternalOrderMember[] | undefined) ?? null,
        (classes.data as { id: string }[] | undefined) ?? null,
      ),
    [members.data, classes.data],
  );
  const rosterPeople = useMemo<EventPagePerson[] | null>(() => {
    if (!roster.data) return null;
    return [...roster.data.rows]
      .sort(compare)
      .map((row) => ({
        row,
        came: rosterRowCame({ status: row.status ?? "UNRECORDED" }),
      }))
      .filter(({ row, came }) => row.invited || came)
      .map(({ row, came }) => ({
        userId: row.user_id,
        name: memberLabel(row.display_name, row.user_id),
        avatarUrl: row.avatar_url ?? null,
        came,
        late: row.status === "LATE",
        excused: row.status === "EXCUSED",
      }));
  }, [roster.data, compare]);

  if (!event) {
    if (statusOf(read.error) === 404) return { status: "gone" };
    if (read.isError) {
      return {
        status: "error",
        error: read.error,
        retrying: read.isFetching,
        retry: () => void read.refetch(),
      };
    }
    return { status: "loading" };
  }

  const type = event.event_type_id
    ? (types.data ?? []).find((entry) => entry.id === event.event_type_id)
    : undefined;
  const cadence = seriesCadenceOf(
    (series.data ?? []) as SeriesEventLike[],
    event as unknown as SeriesEventLike,
  );
  const came =
    phase === "past" && rosterPeople
      ? EVENT_PAGE_WORDS.came(
          rosterPeople.filter((person) => person.came).length,
          rosterPeople.length,
        )
      : null;

  // A dated event (all day, time to be decided) has no end time to say:
  // its `end_time` is the saver's midnight.
  const endShown = eventTiming(event) === "timed" ? event.end_time : null;
  let live: { title: string; detail: string } | null = null;
  if (phase === "live") {
    if (takes) {
      live = rosterPeople ? eventLiveLines(rosterPeople, endShown) : null;
    } else {
      const status = selectOwnAttendance(own.data)?.status;
      live = {
        title: status
          ? EVENT_PAGE_WORDS.ownMark[status]
          : EVENT_PAGE_WORDS.ownMark.none,
        detail: liveDetail(endShown, 0),
      };
    }
  }

  const canUpdateEvents = can("events:update", permissions);
  const decider = { viewerId, canUpdateEvents };
  const excuseRows =
    decides && excuses.data
      ? sortExcusesForReview(excuses.data).map((excuse) => ({
          userId: excuse.user_id,
          name: memberLabel(excuse.display_name, excuse.user_id),
          status: excuse.status,
          meta: excuseMeta(
            excuse,
            excuse.decided_by
              ? excuse.decided_by === viewerId
                ? EVENT_PAGE_WORDS.you
                : nameFor(excuse.decided_by)
              : null,
            now,
          ),
          decidable: canDecideExcuse(excuse, decider),
        }))
      : null;

  const view = myExcuseView({
    required,
    mine: mine.data,
    mineUnanswered: mine.data === undefined,
    ownAttendance: own.data,
    ownUnanswered: own.data === undefined,
    start: event.start_time,
    end: event.end_time,
    opensMinutes: event.check_in_opens_minutes,
    now,
  });
  const receiver = mine.data?.receiver?.display_name?.trim() || null;

  const failed = showsRoster
    ? roster.isError && !roster.data
      ? roster
      : null
    : members.isError && !members.data
      ? members
      : null;
  let people: Extract<EventPage, { status: "ready" }>["people"] = null;
  if (showsRoster) {
    people = rosterPeople
      ? {
          kind: "roster",
          rows: rosterPeople,
          count: EVENT_PAGE_WORDS.required(
            roster.data?.rows.filter((row) => row.required).length ?? 0,
          ),
        }
      : null;
  } else if (invitees) {
    people = {
      kind: "invitees",
      rows: invitees
        // `useEventInvitees` keeps only members with an id.
        .map((member) => ({ ...member, user_id: member.user_id! }))
        .sort(compare)
        .map((member) => ({
          userId: member.user_id,
          name: memberLabel(member.display_name, member.user_id),
          avatarUrl: member.avatar_url ?? null,
          came: false,
          late: false,
          excused: false,
        })),
      count: EVENT_PAGE_WORDS.peopleCount(invitees.length),
    };
  }

  return {
    status: "ready",
    event,
    phase,
    type: type ? { name: type.name, color: type.color_key ?? null } : null,
    required,
    when: eventPageWhen(event, now),
    meta: eventPageMeta(
      {
        location: event.location,
        cadence,
        points: event.point_value,
        came,
      },
      words,
    ),
    askSubtitle: [event.name, formatEventDayTime(event, now)]
      .filter((part): part is string => !!part)
      .join(" · "),
    canEdit: canUpdateEvents,
    canTakeAttendance: takes,
    attendanceAction: showsRoster
      ? phase === "past"
        ? EVENT_PAGE_WORDS.editAttendance
        : EVENT_PAGE_WORDS.takeAttendance
      : null,
    cameLine: came,
    live,
    excuses: excuseRows
      ? {
          rows: excuseRows,
          toDecide: excuseRows.filter((row) => row.decidable).length,
        }
      : null,
    myExcuse: myExcuseCard(view, mine.data?.excuse ?? null, receiver, now),
    people,
    peopleFailed: failed
      ? {
          retry: () => void failed.refetch(),
          retrying: failed.isFetching,
        }
      : null,
  };
}

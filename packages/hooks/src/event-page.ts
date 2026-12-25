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
  ATTENDANCE_READ_PERMISSIONS,
  can,
  canAny,
  EVENT_CALENDAR_ONLY_LABEL,
  EVENT_PAGE_COPY,
  EVENT_TENTATIVE_LABEL,
  eventTakesAttendance,
  eventPagePhase,
  eventTiming,
  startNowOpensMinutes,
  type EventAttendanceFields,
  type EventPagePhase,
  type EventTimingFields,
  DEFAULT_POINT_WORDS,
  readFrappLinks,
  type FrappLink,
  type PointWords,
  type StatusSymbolName,
  midSentence,
  madeEvent,
} from "@repo/validation";
import { useChatOnly } from "./chapter-gates";
import { onFirstTry } from "./first-try";
import { rosterRowCame } from "./event-roster";
import {
  rollCallComparator,
  type FraternalOrderMember,
} from "./fraternal-order";
import { seriesCadenceOf, type SeriesEventLike } from "./event-series";
import { memberLabel } from "./display-names";
import { durationWords } from "./profile-records";
import {
  selectOwnAttendance,
  useAttendance,
  useMyAttendance,
} from "./use-attendance";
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
import {
  eventsQueryKey,
  useEvent,
  useEvents,
  useUpdateEvent,
} from "./use-events";
import { useOverHeldRow, type HeldRowFailure } from "./held-row";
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
 * rule; nothing here copies it. Edit is `events:update`, or having made the
 * event (`madeEvent`), as the server's `assertMayUpdate`.
 */

export type EventDetail = components["schemas"]["EventDetailResponseDto"];

export const EVENT_PAGE_WORDS = {
  back: "Calendar",
  /** The side panel's name while the event reads (#8138). */
  eyebrow: "Event",
  edit: "Edit",
  /** The side panel's expand (#8138): the event on its own page. */
  fullPage: "Full page",
  loading: "Loading the event",
  cantLoad: "Couldn't load this event",
  gone: "This event isn't available. It may have been deleted, or it isn't for you.",
  /** Before the time while it is on, in the "here" colour (Paul, 2026-12-14). */
  now: "Now",
  /** The author's own draft, flagged in the warning colour until it posts. */
  notPosted: "Not posted",
  /** The one white button for whoever takes attendance (R3Phones, R7Phones). */
  takeAttendance: "Take attendance",
  editAttendance: "Edit attendance",
  here: (here: number, of: number) => `${here} of ${of} here`,
  came: EVENT_PAGE_COPY.came,
  until: (end: string) => `Until ${end}`,
  excused: (count: number) => `${count} excused`,
  /**
   * Start now, for whoever may edit the event, in the two hours before it
   * (Paul, 2026-12-15): one question, then the page is the live one.
   */
  startNow: "Start now",
  startNowQuestion: (name: string, at: string) => `Start ${name} at ${at}?`,
  startNowEarly: (minutes: number) =>
    minutes === 1 ? "1 minute early" : `${minutes} minutes early`,
  startNowConfirm: "Start",
  startNowCancel: "Not yet",
  startNowFailed: "Couldn't start it.",
  /**
   * The member's own mark while the event is on: the mark's own word, never
   * a sentence about it (Paul, 2026-12-14: no narrating labels).
   */
  ownMark: {
    none: "Not marked",
    PRESENT: "Here",
    LATE: "Late",
    EXCUSED: "Excused",
    ABSENT: "Absent",
  },
  excuses: "Excuses",
  toDecide: (count: number) => `${count} to decide`,
  approve: "Approve",
  decline: "Decline",
  approvedBy: (name: string) => `Approved by ${name}`,
  declinedBy: (name: string) => `Declined by ${name}`,
  you: "you",
  decideFailed: "Couldn't save that.",
  people: "People",
  required: (count: number) => `${count} required`,
  whosComing: "Who's coming",
  nobodyYet: "Nobody is on this event's list yet.",
  peopleViews: "Who to show",
  all: EVENT_PAGE_COPY.filterAll,
  /** The switch's Here and Absent; after the event, Here is Came. */
  hereFilter: EVENT_PAGE_COPY.filterHere,
  absentFilter: EVENT_PAGE_COPY.filterAbsent,
  nobodyHere: "Nobody here.",
  /** Under Absent, where "Nobody here." would say the opposite. */
  nobodyAbsent: "Nobody absent.",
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
  sendFailed: "Couldn't send that.",
  mine: {
    PENDING: "You asked to be excused",
    APPROVED: "You're excused",
    DECLINED: "Your excuse wasn't accepted",
  } satisfies Record<EventExcuseStatus, string>,
  waitingOn: (name: string | null) =>
    name ? `Waiting on ${name}` : "Waiting on the officers",
  editExcuse: "Edit",
  withdraw: "Withdraw",
  withdrawFailed: "Couldn't withdraw it.",
  /**
   * The head's facts' words (#7897), on hover or a tap of each symbol. Hover
   * words: each names the fact and never explains the rule behind it (Paul,
   * 2026-12-14; `hover-words.ts` in `@repo/validation`).
   */
  facts: {
    required: "Required event",
    tentative: EVENT_TENTATIVE_LABEL,
    calendarOnly: EVENT_CALENDAR_ONLY_LABEL,
    repeats: (cadence: string) => `Repeats ${midSentence(cadence)}`,
    points: (points: string) => points,
  },
  /** A person's mark on People (#7897), as their symbol's word. */
  personStatus: {
    here: "Here",
    came: "Came",
    late: "Late",
    excused: "Excused",
    absent: "Didn't come",
  },
} as const;

/**
 * A fact about the event, drawn as a symbol whose word shows on hover or a
 * tap (#7897; Paul: "there needs to be a clear difference between what is
 * something you change and what's just a fact"). `label` is the few
 * characters drawn beside it, when the symbol alone can't say it: the
 * points' number.
 */
export interface EventPageFact {
  kind: "required" | "repeats" | "points" | "tentative" | "calendarOnly";
  word: string;
  label?: string;
}

/** The head's facts, in the order they are drawn. */
export function eventPageFacts(
  parts: {
    required: boolean;
    cadence?: string | null;
    points?: number | null;
    tentative?: boolean | null;
    calendarOnly?: boolean | null;
  },
  words: PointWords = DEFAULT_POINT_WORDS,
): EventPageFact[] {
  const facts: EventPageFact[] = [];
  if (parts.required) {
    facts.push({ kind: "required", word: EVENT_PAGE_WORDS.facts.required });
  }
  if (parts.cadence) {
    facts.push({
      kind: "repeats",
      word: EVENT_PAGE_WORDS.facts.repeats(parts.cadence),
    });
  }
  if (parts.points && parts.points > 0) {
    facts.push({
      kind: "points",
      word: EVENT_PAGE_WORDS.facts.points(formatPoints(parts.points, words)),
      label: String(parts.points),
    });
  }
  if (parts.tentative) {
    facts.push({ kind: "tentative", word: EVENT_PAGE_WORDS.facts.tentative });
  }
  if (parts.calendarOnly) {
    facts.push({
      kind: "calendarOnly",
      word: EVENT_PAGE_WORDS.facts.calendarOnly,
    });
  }
  return facts;
}

/**
 * A person's mark on People as a status symbol and its word (#7897), or
 * `null` while there is nothing to say: Here (Came, after it), Late,
 * Excused, and after it Didn't come. Who's coming before it marks nobody.
 */
export function eventPersonStatus(
  person: Pick<EventPagePerson, "came" | "late" | "excused">,
  phase: EventPagePhase,
  kind: "roster" | "invitees",
): { status: StatusSymbolName; word: string } | null {
  if (kind !== "roster") return null;
  const words = EVENT_PAGE_WORDS.personStatus;
  if (person.late) return { status: "late", word: words.late };
  if (person.came) {
    return {
      status: "done",
      word: phase === "past" ? words.came : words.here,
    };
  }
  if (person.excused) return { status: "excused", word: words.excused };
  if (phase === "past") return { status: "absent", word: words.absent };
  return null;
}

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
 * included), and Absent (everyone else but the excused, who are neither).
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
  /**
   * Where it stands, as a status symbol (#7897), on a row with no Approve
   * and Decline: its word, and who decided and when (or when it was sent)
   * as its second line. `meta` is then the reason alone.
   */
  mark: { status: StatusSymbolName; word: string; detail: string } | null;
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
      /**
       * The event's own read has landed. Until then the page is Calendar's
       * row for it (`fromList`): a change waits on the server's copy.
       */
      answered: boolean;
      /** That read failed and the row is still up: said as an error toast. */
      unread: HeldRowFailure | null;
      event: EventDetail;
      phase: EventPagePhase;
      /** The event type's name and colour key, when it has one. */
      type: { name: string; color: string | null } | null;
      /**
       * Its type counts study hours (#8758): people come to study, so nobody
       * is offered an agenda or minutes. Ones already there still show.
       */
      studySession: boolean;
      /** The event requires the viewer: the head's Required fact. */
      required: boolean;
      when: string | null;
      /** Required, repeats, points, tentative: symbols with their words. */
      facts: EventPageFact[];
      /** What the event's details say, or `null` for none (#7897). */
      description: string | null;
      /**
       * What is attached to it (#7924): web links and Chapter Files
       * documents, minutes, events and messages, in the event's order.
       */
      attachments: FrappLink[];
      /** "Chapter · Sunday, December 13 · 6:45 – 7:45 PM", the ask's subtitle. */
      askSubtitle: string;
      /**
       * Edit, Start now and the agenda's editing: `events:update`, or the
       * viewer made the event (Paul, 2026-12-16).
       */
      canEdit: boolean;
      /**
       * Holds `events:update` itself: what the event's maker doesn't get,
       * such as Suggested agenda items, whose routes require it.
       */
      canUpdateEvents: boolean;
      canTakeAttendance: boolean;
      /**
       * The attendance button's words once check-in opens, for whoever takes
       * it: Take attendance while it is on, Edit attendance after (3A7,
       * #7006). `null` for anyone else, and before it opens.
       */
      attendanceAction: string | null;
      /**
       * Everyone invited has a mark (here, late, excused or absent), so
       * there is nobody left to mark: the page's Take attendance button steps aside (Paul,
       * 2026-12-15: "Take attendance should go away once taken"). People
       * still marks it, for a mark that needs changing. False while the
       * list is on its way, and for anyone who doesn't take it.
       */
      attendanceComplete: boolean;
      /** After it, for whoever takes it: "9 of 11 came", beside Edit attendance. */
      cameLine: string | null;
      /** `cameLine` is on its way: the page holds its place. */
      cameReading: boolean;
      /**
       * After it, the viewer's own mark at a study session, "Here · 1 hour"
       * (#8758): a host often marks as people leave. While it is on, the
       * hours are in `live`.
       */
      ownStudy: string | null;
      /**
       * Start now's question, for whoever may edit an event that takes
       * attendance, in the two hours before check-in opens; else `null`.
       */
      startNow: { question: string; detail: string } | null;
      /** The phase card: live for everyone; `null` before and after. */
      live: {
        /** "38 of 50 here" (organizer), or the member's own line. */
        title: string;
        /** "Until 7:48 PM · 1 excused". */
        detail: string;
      } | null;
      /** `live` is on its way: the page holds its place. */
      liveReading: boolean;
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

/** An excuse's standing as its symbol, for a row with nothing to press. */
function excuseMark(
  status: EventExcuseStatus,
  when: string,
): NonNullable<EventPageExcuse["mark"]> {
  if (status === "APPROVED") {
    return { status: "done", word: EXCUSE_WORDS.APPROVED, detail: when };
  }
  if (status === "DECLINED") {
    return { status: "absent", word: EXCUSE_WORDS.DECLINED, detail: when };
  }
  return { status: "waiting", word: EXCUSE_WORDS.PENDING, detail: when };
}

const EXCUSE_WORDS: Record<EventExcuseStatus, string> = {
  PENDING: "Waiting for a decision",
  APPROVED: "Approved",
  DECLINED: "Declined",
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

/**
 * Whether everyone invited has been marked, whatever the mark. A list with
 * nobody invited has nobody to mark, and one still loading isn't known to
 * be done.
 */
function attendanceComplete(
  rows: readonly { invited?: boolean; status?: string | null }[] | null,
): boolean {
  const invited = (rows ?? []).filter((row) => row.invited);
  return (
    invited.length > 0 &&
    invited.every((row) => !!row.status && row.status !== "UNRECORDED")
  );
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
export function useEventPage(
  eventId: string,
  options: {
    /**
     * Start from Calendar's row for it (`useEvent`'s `fromList`): the event's
     * own page and the meeting pane. What rests on the server's answers
     * (who takes attendance, who decides excuses) waits for them.
     */
    fromList?: boolean;
  } = {},
): EventPage {
  const words = usePointWords();
  const now = new Date(useNow());
  const read = useEvent(eventId, options);
  const held = useOverHeldRow(read, {
    listKey: eventsQueryKey,
    id: eventId,
    fromList: options.fromList,
  });
  const { answered, failed: unread } = held;
  const event = held.data as EventDetail | undefined;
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
  // A chat only chapter reads the event and changes nothing on it (#8877):
  // the server refuses all but withdrawing the viewer's own excuse.
  const chatOnly = useChatOnly();
  const takes = !!event?.can_take_attendance && !chatOnly;
  const decides = !!event?.can_decide_excuses;
  const showsRoster = takes && phase !== "upcoming";
  // Who came, read only (#7897, today's `events:view_attendance` roster):
  // an officer or chair who may see it but not take it gets the same list
  // without its marking, from `GET /v1/events/:id/attendance`.
  // `can_take_attendance` is false too on an event that takes none
  // (calendar only, time to be decided), where there is no one to list.
  const viewsRoster =
    answered &&
    !takes &&
    phase !== "upcoming" &&
    !!event &&
    eventTakesAttendance(event as unknown as EventTimingFields) &&
    canAny(ATTENDANCE_READ_PERMISSIONS, permissions);

  const roster = useAttendanceRoster(eventId, { enabled: showsRoster });
  const attendance = useAttendance(eventId, { enabled: viewsRoster });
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
  const viewedPeople = useMemo<EventPagePerson[] | null>(() => {
    if (!viewsRoster || !attendance.data || !invitees) return null;
    const marks = new Map(
      (attendance.data as { user_id?: string; status?: string }[])
        .filter((row) => !!row.user_id)
        .map((row) => [row.user_id!, row.status ?? null]),
    );
    // Whoever the event invites, and anyone marked who came without being
    // on its list (a walk-in), as the organizer's roster keeps them.
    const invitedIds = new Set(invitees.map((member) => member.user_id));
    const walkIns = (
      (members.data ?? []) as {
        user_id?: string | null;
        display_name?: string | null;
        avatar_url?: string | null;
      }[]
    ).filter((member) => {
      if (!member.user_id || invitedIds.has(member.user_id)) return false;
      const status = marks.get(member.user_id);
      return status === "PRESENT" || status === "LATE";
    });
    return [...invitees, ...walkIns]
      .map((member) => ({ ...member, user_id: member.user_id! }))
      .sort(compare)
      .map((member) => {
        const status = marks.get(member.user_id) ?? null;
        return {
          userId: member.user_id,
          name: memberLabel(member.display_name, member.user_id),
          avatarUrl: member.avatar_url ?? null,
          came: status === "PRESENT" || status === "LATE",
          late: status === "LATE",
          excused: status === "EXCUSED",
        };
      });
  }, [viewsRoster, attendance.data, invitees, members.data, compare]);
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
  const cameFrom = rosterPeople ?? viewedPeople;
  const came =
    phase === "past" && cameFrom
      ? EVENT_PAGE_WORDS.came(
          cameFrom.filter((person) => person.came).length,
          cameFrom.length,
        )
      : null;

  // A dated event (all day, time to be decided) has no end time to say:
  // its `end_time` is the saver's midnight.
  const endShown = eventTiming(event) === "timed" ? event.end_time : null;
  const ownMark = selectOwnAttendance(own.data);
  let live: { title: string; detail: string } | null = null;
  // Who is here, or the member's own mark, is still being read: its place is
  // held, so nothing beside or under it moves when it lands.
  const liveReading =
    phase === "live" &&
    (answered ? (takes ? roster.isLoading : own.isLoading) : read.isFetching);
  if (phase === "live" && answered) {
    if (takes) {
      live = rosterPeople ? eventLiveLines(rosterPeople, endShown) : null;
    } else if (!own.isLoading && !own.isError) {
      live = {
        title: ownMark
          ? EVENT_PAGE_WORDS.ownMark[ownMark.status]
          : EVENT_PAGE_WORDS.ownMark.none,
        detail: [
          ownMark?.studyMinutes ? durationWords(ownMark.studyMinutes) : null,
          liveDetail(endShown, 0),
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }
  }

  const canUpdateEvents = !chatOnly && can("events:update", permissions);
  // Whoever made the event edits it too (Paul, 2026-12-16), as the server's
  // `assertMayUpdate`; Required and points stay with `events:update`.
  const canEdit =
    !chatOnly && (canUpdateEvents || madeEvent(event, viewerId, permissions));
  const deciding = { viewerId, canUpdateEvents };
  const excuseRows =
    decides && excuses.data
      ? sortExcusesForReview(excuses.data).map((excuse) => {
          const decider = excuse.decided_by
            ? excuse.decided_by === viewerId
              ? EVENT_PAGE_WORDS.you
              : nameFor(excuse.decided_by)
            : null;
          const decidable = !chatOnly && canDecideExcuse(excuse, deciding);
          const meta = excuseMeta(excuse, decider, now);
          const reason = excuse.reason.trim();
          return {
            userId: excuse.user_id,
            name: memberLabel(excuse.display_name, excuse.user_id),
            status: excuse.status,
            // A row to decide keeps its whole line beside its buttons; any
            // other says where it stands with its symbol, the reason below.
            meta: decidable ? meta : reason,
            decidable,
            mark: decidable
              ? null
              : excuseMark(
                  excuse.status,
                  excuseMeta({ ...excuse, reason: "" }, decider, now),
                ),
          };
        })
      : null;

  const asked = myExcuseView({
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
  const view: MyExcuseView = !chatOnly
    ? asked
    : asked.kind === "sent"
      ? { ...asked, canEdit: false }
      : { kind: "none" };
  const receiver = mine.data?.receiver?.display_name?.trim() || null;

  const failed = showsRoster
    ? roster.isError && !roster.data
      ? roster
      : null
    : viewsRoster && attendance.isError && !attendance.data
      ? attendance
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
  } else if (viewsRoster) {
    people = viewedPeople
      ? {
          kind: "roster",
          rows: viewedPeople,
          count: EVENT_PAGE_WORDS.peopleCount(viewedPeople.length),
        }
      : null;
  } else if (invitees && (answered || phase === "upcoming")) {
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
    answered,
    unread,
    event,
    phase,
    type: type ? { name: type.name, color: type.color_key ?? null } : null,
    studySession: type?.counts_study_hours ?? false,
    required,
    when: eventPageWhen(event, now),
    facts: eventPageFacts(
      {
        required,
        cadence,
        points: event.point_value,
        tentative: event.is_tentative,
        calendarOnly: event.calendar_only,
      },
      words,
    ),
    description: event.description?.trim() || null,
    attachments: readFrappLinks(event.attachments),
    askSubtitle: [event.name, formatEventDayTime(event, now)]
      .filter((part): part is string => !!part)
      .join(" · "),
    canEdit,
    canUpdateEvents,
    canTakeAttendance: takes,
    attendanceAction: showsRoster
      ? phase === "past"
        ? EVENT_PAGE_WORDS.editAttendance
        : EVENT_PAGE_WORDS.takeAttendance
      : null,
    attendanceComplete:
      showsRoster && attendanceComplete(roster.data?.rows ?? null),
    cameLine: came,
    cameReading:
      phase === "past" &&
      ((showsRoster && onFirstTry(roster)) ||
        (viewsRoster && onFirstTry(attendance))),
    ownStudy:
      phase === "past" && ownMark?.studyMinutes
        ? `${EVENT_PAGE_WORDS.ownMark[ownMark.status]} · ${durationWords(ownMark.studyMinutes)}`
        : null,
    // Its save counts back from the start time, so it waits for the server's.
    startNow: answered ? eventStartNow(event, phase, canEdit, now) : null,
    live,
    liveReading,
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

type StartNowEvent = Pick<
  EventDetail,
  "name" | "start_time" | "end_time" | "check_in_opens_minutes"
>;

function startNowLead(event: StartNowEvent, now: number): number | null {
  if (typeof event.start_time !== "string") return null;
  if (typeof event.end_time !== "string") return null;
  return startNowOpensMinutes(
    new Date(event.start_time),
    new Date(event.end_time),
    event.check_in_opens_minutes,
    now,
  );
}

/** Start now's question, or `null` when it isn't offered (see `startNowOpensMinutes`). */
export function eventStartNow(
  event: EventDetail,
  phase: EventPagePhase,
  canEdit: boolean,
  now: Date,
): { question: string; detail: string } | null {
  if (!canEdit || phase !== "upcoming") return null;
  const timing = event as unknown as EventTimingFields;
  // A meeting with a start to bring forward: not an all-day one.
  if (!eventTakesAttendance(timing) || eventTiming(timing) !== "timed") {
    return null;
  }
  if (startNowLead(event, now.getTime()) === null) return null;
  const early = Math.ceil(
    (new Date(event.start_time as string).getTime() - now.getTime()) / 60_000,
  );
  return {
    question: EVENT_PAGE_WORDS.startNowQuestion(
      event.name,
      formatClockShort(now),
    ),
    detail: EVENT_PAGE_WORDS.startNowEarly(early),
  };
}

/**
 * Start now's save: opens check-in at this moment, read when it is pressed
 * rather than when the question was drawn, and leaves the start where it
 * is (`startNowOpensMinutes`). Only this meeting, never its series.
 */
export function useStartNow(event: (StartNowEvent & { id: string }) | null): {
  start: () => Promise<boolean>;
  pending: boolean;
} {
  const update = useUpdateEvent();
  return {
    pending: update.isPending,
    start: async () => {
      const lead = event ? startNowLead(event, Date.now()) : null;
      if (!event || lead === null) return false;
      await update.mutateAsync({
        id: event.id,
        body: { check_in_opens_minutes: lead },
      });
      return true;
    },
  };
}

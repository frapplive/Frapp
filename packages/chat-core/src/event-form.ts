import { localIsoDate } from "@repo/formatting";
import {
  attendanceFromEvent,
  attendanceInvitesNobody,
  attendanceOnCalendarOnly,
  attendanceToWire,
  emptyAttendanceDraft,
  eventDatesProblem,
  eventIsDated,
  eventLastDay,
  eventRequiresAnyone,
  eventTakesAttendance,
  eventTiming,
  noRepeatDraft,
  othersInvitedForCreate,
  peopleForCreate,
  POINTS_ADJUSTMENT_MAX,
  repeatDraftFromRule,
  repeatRuleForEdit,
  repeatRuleOf,
  repeatSummary,
  withEveryone,
  type EventAttendanceDraft,
  type EventAttendanceStatus,
  type EventEditStored,
  type EventEditValues,
  type EventTiming,
  type RepeatDraft,
  type RepeatEditSeries,
  type RepeatRuleResult,
} from "@repo/validation";
import { localDateTimeToIso } from "./dispatch";
import {
  eventEndFollowing,
  eventQuickDraftFrom,
  type EventQuickDraft,
} from "./event-quick-draft";
import type { EventFormPrefill } from "./integrations";

/**
 * The new app's New event form, and Edit, which is the same form (R15Calendar,
 * cutover 3A9, #7008): web's pane and the phone's screen both hold this
 * draft and ask it everything, so the two can't drift. It grows the plus's
 * quick draft (`event-quick-draft.ts`) by the board's rows, in its order:
 * the type chips, When (a day and two times, or All day), Repeats, Where,
 * Who, Required, Points for coming, details, and More options.
 *
 * The rules underneath are `@repo/validation`'s, which today's forms use
 * too: who is invited (`event-attendance`), how it repeats (`repeat-draft`),
 * all day (`event-timing`), and what an edit sends (`event-edit`). This
 * module only joins them to the board's rows.
 */
export interface EventFormDraft extends Omit<
  EventQuickDraft,
  "location" | "pointValue"
> {
  /**
   * The chapter's event type (`event_type_id`), or `null`. Picking one fills
   * the rest ({@link withEventFormType}) and colours the form.
   */
  eventTypeId: string | null;
  /**
   * The name the last picked type wrote, so another pick replaces it but
   * never a name someone typed.
   */
  typeFilledName: string | null;
  /** All day: `date` to `lastDay`, no times. */
  allDay: boolean;
  /** An all-day event's last day (`YYYY-MM-DD`), or `null` for one day. */
  lastDay: string | null;
  location: string;
  /** Who is invited and who must come: Who and Required draw it. */
  attendance: EventAttendanceDraft;
  repeat: RepeatDraft;
  /** Points for coming, as typed. Blank reads as none. */
  pointsInput: string;
  description: string;
  /** More options: the event might not happen. */
  tentative: boolean;
  /** Whether More options is open, kept with the draft. */
  moreOpen: boolean;
}

/** Points for coming on a new event: the spec's default. */
export const EVENT_FORM_DEFAULT_POINTS = 10;

/**
 * A new event's draft, from whatever the plus, a `/event`, a calendar day or
 * a posted meeting's Coming up date gives it. It starts optional for
 * everyone, as `/event` makes one: a required event marks whoever misses it
 * absent, so that is a choice, not a default.
 */
export function eventFormDraftFrom(
  prefill: EventFormPrefill & { description?: string } = {},
  now: Date = new Date(),
): EventFormDraft {
  const quick = eventQuickDraftFrom(prefill, now);
  return {
    name: quick.name,
    date: quick.date,
    startTime: quick.startTime,
    endTime: quick.endTime,
    eventTypeId: null,
    typeFilledName: null,
    allDay: false,
    lastDay: null,
    location: quick.location ?? "",
    attendance: emptyAttendanceDraft(),
    repeat: noRepeatDraft(),
    pointsInput: String(quick.pointValue ?? EVENT_FORM_DEFAULT_POINTS),
    description: prefill.description ?? "",
    tentative: false,
    moreOpen: false,
  };
}

const pad = (value: number) => String(value).padStart(2, "0");
const wallTime = (at: Date) => `${pad(at.getHours())}:${pad(at.getMinutes())}`;

/**
 * An event as stored, read back into the form for Edit. Its times are read
 * on this device's clock, as the form shows them. `seriesRule` is the
 * series' rule (`seriesRuleOf` in `@repo/validation`), so a meeting of a
 * series shows how the series repeats.
 */
export function eventFormDraftOf(
  event: EventEditStored,
  seriesRule: string | null,
): EventFormDraft {
  const dated = eventIsDated(event);
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  const date =
    dated && event.start_date ? event.start_date : localIsoDate(start);
  const last = dated ? eventLastDay(event) : null;
  return {
    name: event.name,
    date,
    startTime: dated ? "" : wallTime(start),
    endTime: dated ? "" : wallTime(end),
    eventTypeId: event.event_type_id,
    typeFilledName: null,
    allDay: eventTiming(event) === "all_day",
    lastDay: last && last !== date ? last : null,
    location: event.location ?? "",
    attendance: attendanceFromEvent(event.attendance),
    repeat: repeatDraftFromRule(seriesRule),
    pointsInput: String(event.point_value ?? 0),
    description: event.description ?? "",
    tentative: event.is_tentative === true,
    moreOpen: false,
  };
}

/**
 * The draft's shape. The board draws no Time TBD, so a stored one opens
 * timed with its times blank, and saving it asks for them.
 */
export function eventFormTiming(
  draft: Pick<EventFormDraft, "allDay">,
): EventTiming {
  return draft.allDay ? "all_day" : "timed";
}

/**
 * The draft after its start moves: the end keeps the event's length, as the
 * quick form's does (rulebook § 4).
 */
export function withEventFormStart(
  draft: EventFormDraft,
  startTime: string,
): EventFormDraft {
  return {
    ...draft,
    startTime,
    endTime: eventEndFollowing(draft, startTime),
  };
}

/** What a type chip carries into the form (`EventTypeDto`). */
export interface EventFormType {
  id: string;
  name: string;
  point_value: number;
  is_mandatory: boolean;
}

/**
 * The draft after a type chip is pressed (`spec/behavior/events.md`
 * § Event types). Pressing the held one lets it go and changes nothing
 * else. Picking one sets its points and whether everyone must come, and its
 * name when the name is blank or still the last pick's. For someone who
 * can't make anyone required or attach points (`setsRequirements` false,
 * #3709) it only names the event.
 */
export function withEventFormType(
  draft: EventFormDraft,
  type: EventFormType,
  setsRequirements = true,
): EventFormDraft {
  if (draft.eventTypeId === type.id) return { ...draft, eventTypeId: null };
  const next: EventFormDraft = { ...draft, eventTypeId: type.id };
  if (setsRequirements) {
    next.pointsInput = String(type.point_value);
    next.attendance = withEventFormRequired(
      draft.attendance,
      type.is_mandatory,
    );
  }
  if (draft.name.trim() === "" || draft.name === draft.typeFilledName) {
    next.name = type.name;
    next.typeFilledName = type.name;
  }
  return next;
}

/** Who the form's Who row lists: Everyone, and the roles and people named. */
export interface EventFormWho {
  everyone: boolean;
  /** Role ids, or tier entries, invited. */
  roles: string[];
  /** User ids invited one by one. */
  people: string[];
}

const invited = (status: EventAttendanceStatus) => status !== "not_invited";

/**
 * The Who row's chips: Everyone while the chapter is invited, then each role
 * and person invited apart from it. One left out (Not invited) isn't a chip;
 * a stored event that leaves someone out keeps it through the form.
 */
export function eventFormWho(attendance: EventAttendanceDraft): EventFormWho {
  return {
    everyone: invited(attendance.everyone),
    roles: Object.entries(attendance.roles)
      .filter(([, status]) => invited(status))
      .map(([id]) => id),
    people: Object.entries(attendance.people ?? {})
      .filter(([, status]) => invited(status))
      .map(([id]) => id),
  };
}

/**
 * Required: on when everyone the event invites must come. An event that
 * requires some and not others (made in today's form) reads as off; turning
 * it on makes them all required.
 */
export function eventFormRequired(attendance: EventAttendanceDraft): boolean {
  if (attendance.calendarOnly) return false;
  const statuses = [
    attendance.everyone,
    ...Object.values(attendance.roles),
    ...Object.values(attendance.people ?? {}),
  ].filter(invited);
  return statuses.length > 0 && statuses.every((s) => s === "required");
}

/** The status a new pick gets: Required's. */
const statusFor = (attendance: EventAttendanceDraft): EventAttendanceStatus =>
  eventFormRequired(attendance) ? "required" : "optional";

/** Required turned on or off: every invited entry follows it. */
export function withEventFormRequired(
  attendance: EventAttendanceDraft,
  required: boolean,
): EventAttendanceDraft {
  if (attendance.calendarOnly) return attendance;
  const status: EventAttendanceStatus = required ? "required" : "optional";
  const follow = (entries: Record<string, EventAttendanceStatus>) =>
    Object.fromEntries(
      Object.entries(entries).map(([id, s]) => [id, invited(s) ? status : s]),
    );
  const everyone = invited(attendance.everyone) ? status : "not_invited";
  return withEveryone(
    {
      ...attendance,
      roles: follow(attendance.roles),
      people: follow(attendance.people ?? {}),
    },
    everyone,
  );
}

/**
 * A role or person added from Add people or roles. Naming someone narrows
 * the event to who is named, so Everyone goes, as a guest list does; adding
 * Everyone back invites the chapter again.
 */
export function withEventFormWhoAdded(
  attendance: EventAttendanceDraft,
  kind: "role" | "person",
  id: string,
): EventAttendanceDraft {
  const status = attendance.calendarOnly ? "optional" : statusFor(attendance);
  // The chapter's default leaves; each entry already named keeps its answer.
  const narrowed: EventAttendanceDraft = {
    ...attendance,
    everyone: "not_invited",
  };
  if (kind === "role") {
    return { ...narrowed, roles: { ...attendance.roles, [id]: status } };
  }
  return {
    ...narrowed,
    people: { ...(attendance.people ?? {}), [id]: status },
  };
}

/** Everyone's chip added back: the chapter is invited, as Required says. */
export function withEventFormEveryone(
  attendance: EventAttendanceDraft,
): EventAttendanceDraft {
  if (invited(attendance.everyone)) return attendance;
  return withEveryone(attendance, statusFor(attendance));
}

/** A chip's ×: Everyone, a role or a person comes off Who. */
export function withEventFormWhoRemoved(
  attendance: EventAttendanceDraft,
  kind: "everyone" | "role" | "person",
  id?: string,
): EventAttendanceDraft {
  if (kind === "everyone") {
    return { ...attendance, everyone: "not_invited" };
  }
  if (kind === "role" && id) {
    const roles = { ...attendance.roles };
    delete roles[id];
    return { ...attendance, roles };
  }
  if (kind === "person" && id) {
    const people = { ...(attendance.people ?? {}) };
    delete people[id];
    return { ...attendance, people };
  }
  return attendance;
}

/** More options' On the calendar only: nobody comes, so nobody is marked. */
export function withEventFormCalendarOnly(
  attendance: EventAttendanceDraft,
  on: boolean,
): EventAttendanceDraft {
  if (on) return attendanceOnCalendarOnly(attendance);
  if (!attendance.calendarOnly) return attendance;
  return { ...attendance, calendarOnly: false };
}

/** The form's words for what it still needs, and the series question. */
export const EVENT_FORM_WORDS = {
  needsName: "Name the event first",
  needsTime: "Set when it starts and ends",
  endsFirst: "End it after it starts",
  startPassed: "That start has already passed",
  needsWho: "Choose who it's for",
  onlyOfficersRequire: "Only officers who manage events can make one required",
  points: `Points must be a whole number, up to ${POINTS_ADJUSTMENT_MAX.toLocaleString("en-US")}`,
  seriesTitle: "Change which events?",
  seriesThis: "This event",
  seriesUpcoming: "All upcoming events",
  /** Under "All upcoming events": the server never rewrites a past one. */
  seriesUpcomingNote: "Events that already happened stay as they were",
} as const;

/**
 * Whether Create can be pressed: a name and a time, as the board says
 * ("Create stays grey until there is a name and a time"). Anything else
 * wrong is said when it is pressed ({@link checkEventForm}).
 */
export function eventFormReady(draft: EventFormDraft): boolean {
  if (!draft.name.trim() || !draft.date) return false;
  return draft.allDay || (!!draft.startTime && !!draft.endTime);
}

/** The create body a draft makes: `POST /v1/events`'s. */
export interface EventFormBody {
  name: string;
  start_time?: string;
  end_time?: string;
  timing?: "all_day";
  start_date?: string;
  end_date?: string;
  is_tentative?: true;
  calendar_only?: true;
  location?: string;
  description?: string;
  point_value: number;
  is_mandatory: boolean;
  others_invited?: boolean;
  required_role_ids?: string[];
  optional_role_ids?: string[];
  excluded_role_ids?: string[];
  required_user_ids?: string[];
  optional_user_ids?: string[];
  excluded_user_ids?: string[];
  recurrence_rule?: string;
  event_type_id?: string;
}

/** Which row a problem belongs under. */
export type EventFormField = "name" | "when" | "repeat" | "who" | "points";

export type EventFormCheck<T> =
  | { ok: true; value: T }
  | { ok: false; field: EventFormField; problem: string };

interface CheckOptions {
  now: Date;
  /** Holds `events:update` (#3709): may require people and give points. */
  setsRequirements: boolean;
}

/** The draft's start and end as instants, or what is wrong with them. */
function timesOf(
  draft: EventFormDraft,
): EventFormCheck<{ start: Date; end: Date }> {
  if (draft.allDay) {
    const start = localDateTimeToIso(draft.date, "00:00");
    if (!start) {
      return { ok: false, field: "when", problem: EVENT_FORM_WORDS.needsTime };
    }
    const at = new Date(start);
    return { ok: true, value: { start: at, end: at } };
  }
  const start = draft.startTime
    ? localDateTimeToIso(draft.date, draft.startTime)
    : null;
  const end = draft.endTime
    ? localDateTimeToIso(draft.date, draft.endTime)
    : null;
  if (!start || !end) {
    return { ok: false, field: "when", problem: EVENT_FORM_WORDS.needsTime };
  }
  if (new Date(end).getTime() <= new Date(start).getTime()) {
    return { ok: false, field: "when", problem: EVENT_FORM_WORDS.endsFirst };
  }
  return { ok: true, value: { start: new Date(start), end: new Date(end) } };
}

/** Points for coming, as typed: blank is none. */
function pointsOf(input: string): number | null {
  const text = input.trim();
  if (!text) return 0;
  if (!/^\d{1,6}$/.test(text)) return null;
  const points = Number(text);
  return points <= POINTS_ADJUSTMENT_MAX ? points : null;
}

/** The checks a create and an edit share, in the board's order. */
function checkShared(
  draft: EventFormDraft,
  { setsRequirements }: CheckOptions,
  repeatOf: (start: Date) => RepeatRuleResult,
): EventFormCheck<{
  name: string;
  start: Date;
  end: Date;
  rule: string | null;
  points: number | null;
}> {
  const name = draft.name.trim();
  if (!name) {
    return { ok: false, field: "name", problem: EVENT_FORM_WORDS.needsName };
  }
  const times = timesOf(draft);
  if (!times.ok) return times;
  const { start, end } = times.value;
  if (draft.allDay) {
    const problem = eventDatesProblem("all_day", draft.date, draft.lastDay);
    if (problem) return { ok: false, field: "when", problem };
  }
  // A repeating event stays timed (#6098): an all-day one sends no rule.
  const repeat = draft.allDay
    ? ({ ok: true, rule: null } as const)
    : repeatOf(start);
  if (!repeat.ok) return { ok: false, field: "repeat", problem: repeat.error };
  const wire = attendanceToWire(draft.attendance);
  if (attendanceInvitesNobody(wire)) {
    return { ok: false, field: "who", problem: EVENT_FORM_WORDS.needsWho };
  }
  if (!setsRequirements && eventRequiresAnyone(wire)) {
    return {
      ok: false,
      field: "who",
      problem: EVENT_FORM_WORDS.onlyOfficersRequire,
    };
  }
  // Points belong to an event people come to: not one on the calendar only,
  // and not from someone who can't give them.
  const takes = eventTakesAttendance({
    timing: eventFormTiming(draft),
    calendar_only: draft.attendance.calendarOnly === true,
  });
  let points: number | null = null;
  if (takes && setsRequirements) {
    points = pointsOf(draft.pointsInput);
    if (points === null) {
      return { ok: false, field: "points", problem: EVENT_FORM_WORDS.points };
    }
  }
  return { ok: true, value: { name, start, end, rule: repeat.rule, points } };
}

/**
 * The draft as a create body, or the first thing wrong with it, with the row
 * to say it under. A new event can't start in the past: one made after it
 * ended would drop off Calendar on save, and a required one would mark the
 * chapter absent.
 */
export function checkEventForm(
  draft: EventFormDraft,
  options: CheckOptions,
): EventFormCheck<EventFormBody> {
  const checked = checkShared(draft, options, (start) =>
    repeatRuleOf(draft.repeat, start),
  );
  if (!checked.ok) return checked;
  const { name, start, end, rule, points } = checked.value;
  if (
    draft.allDay ? draft.date < localIsoDate(options.now) : start < options.now
  ) {
    return { ok: false, field: "when", problem: EVENT_FORM_WORDS.startPassed };
  }
  const wire = attendanceToWire(draft.attendance);
  const body: EventFormBody = {
    name,
    point_value: points ?? 0,
    is_mandatory: wire.is_mandatory,
  };
  if (draft.allDay) {
    body.timing = "all_day";
    body.start_date = draft.date;
    if (draft.lastDay && draft.lastDay !== draft.date) {
      body.end_date = draft.lastDay;
    }
  } else {
    body.start_time = start.toISOString();
    body.end_time = end.toISOString();
  }
  // Sent only when set, so a plain event still creates against an API that
  // predates them, which refuses a key it doesn't know.
  if (draft.tentative) body.is_tentative = true;
  if (draft.attendance.calendarOnly) body.calendar_only = true;
  const othersInvited = othersInvitedForCreate(wire);
  if (othersInvited !== undefined) body.others_invited = othersInvited;
  if (wire.required_role_ids.length > 0) {
    body.required_role_ids = wire.required_role_ids;
  }
  if (wire.optional_role_ids.length > 0) {
    body.optional_role_ids = wire.optional_role_ids;
  }
  if (wire.excluded_role_ids.length > 0) {
    body.excluded_role_ids = wire.excluded_role_ids;
  }
  Object.assign(body, peopleForCreate(wire));
  const location = draft.location.trim();
  if (location) body.location = location;
  const description = draft.description.trim();
  if (description) body.description = description;
  if (rule) body.recurrence_rule = rule;
  if (draft.eventTypeId) body.event_type_id = draft.eventTypeId;
  return { ok: true, value: body };
}

/**
 * The draft as an edit's values, for `eventEditPatch` in `@repo/validation`
 * to turn into only what changed: a field the board doesn't draw (the
 * check-in zone, when check-in opens, the agenda, notes) is never sent, so
 * an edit can't wipe it. `series` is the series a Repeat change applies to
 * (`repeatEditSeriesOf`), on a meeting of one. An edit may keep a start
 * that has passed; the server decides what a started event takes.
 */
export function eventFormEditValues(
  draft: EventFormDraft,
  options: CheckOptions & { series?: RepeatEditSeries },
): EventFormCheck<EventEditValues> {
  const checked = checkShared(draft, options, (start) =>
    options.series
      ? repeatRuleForEdit(draft.repeat, options.series)
      : repeatRuleOf(draft.repeat, start),
  );
  if (!checked.ok) return checked;
  const { name, start, end, rule, points } = checked.value;
  const values: EventEditValues = {
    name,
    timing: eventFormTiming(draft),
    is_tentative: draft.tentative,
    calendar_only: draft.attendance.calendarOnly === true,
    location: draft.location,
    description: draft.description,
    attendance: attendanceToWire(draft.attendance),
    event_type_id: draft.eventTypeId,
  };
  if (draft.allDay) {
    values.start_date = draft.date;
    values.end_date =
      draft.lastDay && draft.lastDay !== draft.date ? draft.lastDay : null;
  } else {
    values.start = start;
    values.end = end;
    values.recurrence_rule = rule;
  }
  if (points !== null) values.point_value = points;
  return { ok: true, value: values };
}

/**
 * The line under "Change which events?": "Chapter repeats every Sunday."
 * (R15Calendar), from the series as the form shows it.
 */
export function eventFormSeriesLine(draft: EventFormDraft): string {
  const start = timesOf(draft);
  const name = draft.name.trim() || "This event";
  if (!start.ok || draft.repeat.preset === "NONE") return `${name} repeats.`;
  const summary = repeatSummary(draft.repeat, start.value.start);
  return `${name} repeats ${summary.charAt(0).toLowerCase()}${summary.slice(1)}.`;
}

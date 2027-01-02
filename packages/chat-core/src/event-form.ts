import {
  datedDaysThisYear,
  localClock,
  localIsoDate,
  nameForThisYear,
  sameWeekdayThisYear,
} from "@repo/formatting";
import {
  CHECK_IN_OPENS_ERROR,
  checkInOpensMinutes,
  DEFAULT_CHECK_IN_OPENS_MINUTES,
  parseCheckInOpens,
  addEventDays,
  attendanceFromEvent,
  attendanceInvitesNobody,
  attendanceOnCalendarOnly,
  attendanceToWire,
  emptyAttendanceDraft,
  isEmptyEventPatch,
  EVENT_ATTENDANCE_LABELS,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  eventDatesProblem,
  eventDayNumber,
  eventDefaultAttendance,
  eventEditPatch,
  eventIsDated,
  eventLastDay,
  eventNoBaseRoleAttendance,
  eventRequiresAnyone,
  eventCarriesOfficerSettings,
  eventEditKeepsAttendance,
  eventTakesAttendance,
  eventTiming,
  midSentence,
  NO_BASE_ROLE_ENTRY,
  noRepeatDraft,
  othersInvitedForCreate,
  peopleForCreate,
  repeatDraftFromRule,
  repeatEditSeriesOf,
  repeatRuleForEdit,
  repeatRuleOf,
  repeatSummary,
  saveConflictFor,
  saveScopeFor,
  SERIES_SCOPE_COPY,
  tooLongRefusal,
  withAttendanceOff,
  withEveryone,
  withRole,
  type EventAttendanceDraft,
  type EventAttendanceFields,
  type EventAttendanceStatus,
  type EventEditPatch,
  type EventEditScope,
  type EventEditStored,
  type EventEditTarget,
  type EventEditValues,
  type EventTiming,
  type RepeatDraft,
  type RepeatEditSeries,
  type RepeatRuleResult,
  type SeriesEventFields,
  raised,
  storedZone,
  type PointWords,
} from "@repo/validation";
import { localDateTimeToIso, type EventCardTrack } from "./dispatch";
import {
  EVENT_QUICK_PROBLEMS,
  eventEndFollowing,
  eventQuickDraftFrom,
  type EventQuickDraft,
} from "./event-quick-draft";
import type { EventFormPrefill } from "./integrations";
import { pointsFromInput, POINTS_INPUT_PROBLEM } from "./points-input";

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
   * The day a timed event ends (`YYYY-MM-DD`): `date` unless it runs past
   * midnight or over several days, as today's editor allows.
   */
  endDate: string;
  /**
   * The chapter's event type (`event_type_id`), or `null`. Picking one fills
   * the rest ({@link withEventFormType}) and colours the form.
   */
  eventTypeId: string | null;
  /**
   * The name the last picked type wrote, so another pick replaces it but
   * never a name someone typed, as today's phone form does.
   */
  typeFilledName: string | null;
  /** All day: `date` to `lastDay`, no times. */
  allDay: boolean;
  /**
   * Time TBD (#7897): the day is set and the time isn't yet. Never with
   * `allDay`; it takes no attendance until a time is set.
   */
  timeTbd: boolean;
  /** An all-day event's last day (`YYYY-MM-DD`), or `null` for one day. */
  lastDay: string | null;
  location: string;
  /** Who is invited and who must come: Who and Required draw it. */
  attendance: EventAttendanceDraft;
  /**
   * Required, as the switch shows it: what each pick added to Who gets. Kept
   * apart from `attendance`, so it holds while Who is emptied and refilled.
   */
  required: boolean;
  repeat: RepeatDraft;
  /** Points for coming, as typed. Blank reads as none. */
  pointsInput: string;
  description: string;
  /**
   * The organizer's notes, only where a drafted change writes them
   * ({@link withEventFormChanges}). The form has no row for them otherwise,
   * and never sends what it doesn't show.
   */
  notes?: string;
  /** More options: the event might not happen. */
  tentative: boolean;
  /**
   * More options, Shows in (#7689): the channel an officer picked for the
   * event's header card, or `null` while the same people rule decides.
   */
  showsIn: string | null;
  /** Whether More options is open, kept with the draft. */
  moreOpen: boolean;
  /**
   * More options' Check-in opens (#7897): minutes before the start, as
   * typed. Blank is the default (`parseCheckInOpens`).
   */
  checkInOpens: string;
  /** The check-in zone's name, as typed. */
  zoneName: string;
  /**
   * The check-in zone's corners as typed, latitude and longitude, in order:
   * none, or at least three (`eventFormZone`). Members must be inside it to
   * check in.
   */
  zone: EventFormZonePoint[];
}

/** One corner of the check-in zone as typed. */
export interface EventFormZonePoint {
  lat: string;
  lng: string;
}

/** Points for coming on a new event: the spec's default. */
const EVENT_FORM_DEFAULT_POINTS = 10;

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
    endDate: quick.date,
    eventTypeId: null,
    typeFilledName: null,
    allDay: false,
    timeTbd: false,
    lastDay: null,
    location: quick.location ?? "",
    attendance: emptyAttendanceDraft(),
    required: false,
    repeat: noRepeatDraft(),
    pointsInput: String(quick.pointValue ?? EVENT_FORM_DEFAULT_POINTS),
    description: prefill.description ?? "",
    tentative: false,
    showsIn: null,
    moreOpen: false,
    checkInOpens: String(DEFAULT_CHECK_IN_OPENS_MINUTES),
    zoneName: "",
    zone: [],
  };
}

/**
 * New event opened already filled in (#6335, #7590): a Find a time's
 * Schedule hands it the card's title and details and one proposed time.
 * Kept under its own `key`, so it never takes the plus's or Calendar's
 * draft, and posting its card to `channelId` when the event can carry one,
 * as an event made from that conversation's plus does.
 */
export interface EventFormTemplate {
  key: string;
  draft: EventFormDraft;
  /** The conversation whose card the event posts, or `null` for none. */
  channelId: string | null;
}

/**
 * A template as New event opens it, on web and the phone (#7590): `track`
 * is the conversation's card bookkeeping (`useChatChannel().trackEventCard`),
 * so the event's card lands in the conversation as legacy's editor posts it.
 * `@repo/hooks/event-form`'s `createEventFromForm` uses it.
 */
export type EventFormTemplateOpening = EventFormTemplate & {
  track: (channelId: string, name: string) => EventCardTrack;
  /** Why it can't be made any more, said by the greyed Create. */
  hold?: string | null;
};

/**
 * A new event's draft for a known start and end (ISO instants), read on
 * this device's clock as the form shows them, with the day it ends: a time
 * past midnight ends the next day, as today's editor allows.
 */
export function eventFormDraftOfTimes(
  times: {
    name: string;
    description: string;
    startsAt: string;
    endsAt: string;
  },
  now: Date = new Date(),
): EventFormDraft {
  const start = new Date(times.startsAt);
  const end = new Date(times.endsAt);
  return {
    ...eventFormDraftFrom(
      {
        name: times.name,
        description: times.description,
        date: localIsoDate(start),
        startTime: localClock(start),
        endTime: localClock(end),
      },
      now,
    ),
    endDate: localIsoDate(end),
  };
}

const invited = (status: EventAttendanceStatus) => status !== "not_invited";

/**
 * Whether `entry` was invited beside Everyone, who leaves it out (#8816), and
 * needn't come: how Invite asks it, whatever Required says of Everyone.
 */
const optionalBeside = (attendance: EventAttendanceDraft, entry: string) =>
  invited(attendance.everyone) &&
  attendance.off?.includes(entry) === true &&
  attendance.roles[entry] === "optional";

/**
 * Whether everyone a stored rule invites must come: what Required reads
 * when Edit opens. An event that requires some and not others (made in
 * today's form) reads as off; whoever was invited beside Everyone doesn't
 * count, since coming is optional for them unless someone chose otherwise.
 */
function requiresAllInvited(attendance: EventAttendanceDraft): boolean {
  if (attendance.calendarOnly) return false;
  const statuses = [
    attendance.everyone,
    ...Object.entries(attendance.roles)
      .filter(([id]) => !optionalBeside(attendance, id))
      .map(([, status]) => status),
    ...Object.values(attendance.people ?? {}),
  ].filter(invited);
  return statuses.length > 0 && statuses.every((s) => s === "required");
}

/**
 * The draft with who comes changed, and Required's switch read off it, so it
 * never says one thing while Who says another. It holds while nobody is
 * invited, for whoever is added next, and on the calendar only.
 */
function withWho(
  draft: EventFormDraft,
  attendance: EventAttendanceDraft,
): EventFormDraft {
  const next = { ...draft, attendance };
  return eventFormRequiredEntries(next).length === 0
    ? next
    : { ...next, required: requiresAllInvited(attendance) };
}

/** Each role, tier or no-base-role entry a stored event names, and its answer. */
function namedByEvent(
  event: EventAttendanceFields,
): [entry: string, status: EventAttendanceStatus][] {
  const picks = event.attendance_picks;
  const as = (
    status: EventAttendanceStatus,
    list: readonly string[] | null | undefined,
  ) => (list ?? []).map((id): [string, EventAttendanceStatus] => [id, status]);
  const noBaseRole = eventNoBaseRoleAttendance(event);
  return [
    ...as("required", picks?.required ?? event.required_role_ids),
    ...as("optional", picks?.optional ?? event.optional_role_ids),
    ...as("not_invited", picks?.not_invited ?? event.excluded_role_ids),
    ...as(noBaseRole ?? "optional", noBaseRole ? [NO_BASE_ROLE_ENTRY] : []),
  ];
}

/** What Everyone is asked at a stored event, as the form's draft holds it. */
const everyoneAt = (event: EventAttendanceFields): EventAttendanceStatus =>
  event.calendar_only ? "optional" : eventDefaultAttendance(event);

/**
 * A stored event's attendance as a draft, before the chapter's roles are
 * known: a role listed with Everyone's own answer is kept, since it may be
 * one Everyone leaves out that was invited (#8816). {@link withEventFormOff}
 * and {@link withEventFormStoredOff} let it go when it isn't.
 */
function attendanceAsStored(
  event: EventAttendanceFields,
): EventAttendanceDraft {
  const everyone = everyoneAt(event);
  return attendanceFromEvent(
    event,
    invited(everyone)
      ? namedByEvent(event)
          .filter(([, status]) => status === everyone)
          .map(([id]) => id)
      : [],
  );
}

/** `off` as a draft holds it, or the draft itself when it already does. */
function withOff(
  draft: EventFormDraft,
  off: readonly string[],
): EventFormDraft {
  const { attendance } = draft;
  const held = attendance.off ?? [];
  if (
    held.length === off.length &&
    off.every(
      (id) =>
        held.includes(id) &&
        (!invited(attendance.everyone) || attendance.roles[id] !== undefined),
    )
  ) {
    return draft;
  }
  return withWho(draft, withAttendanceOff(attendance, off));
}

/**
 * New event's draft with whom the chapter's Events switches leave out now
 * (`attendanceOffEntries`, #8816), or as it is while the roles are out
 * (`off` null; the API leaves the same people out of a plain event then).
 * Asked every time the form reads its draft, so a draft opened before the
 * roles loaded, one kept from before a switch was flipped, a Duplicate, last
 * year's event and a proposed one all say who is left out today. Who an
 * officer invited stays invited.
 */
export function withEventFormOff(
  draft: EventFormDraft,
  off: readonly string[] | null,
): EventFormDraft {
  return off === null ? draft : withOff(draft, off);
}

/**
 * Edit's draft with whom Everyone leaves out at this event. The switches
 * never move anyone on an event already made: one for everyone leaves out
 * whom it was made leaving out, and only one that wasn't takes today's
 * switches, for when Everyone is added to it, as the API does.
 */
export function withEventFormStoredOff(
  draft: EventFormDraft,
  stored: EventAttendanceFields,
  off: readonly string[] | null,
): EventFormDraft {
  if (off === null) return draft;
  if (!invited(everyoneAt(stored))) return withOff(draft, off);
  return withOff(draft, [
    ...new Set(
      namedByEvent(stored)
        .filter(
          ([id, status]) =>
            status === "not_invited" ||
            id === NO_BASE_ROLE_ENTRY ||
            off.includes(id),
        )
        .map(([id]) => id),
    ),
  ]);
}

/**
 * An event as stored, read back into the form for Edit. Its times are read
 * on this device's clock, as the form shows them, with the day it ends.
 * `seriesRule` is the series' rule (`seriesRuleOf` in `@repo/validation`),
 * so a meeting of a series shows how the series repeats.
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
  const attendance = attendanceAsStored(event.attendance);
  return {
    name: event.name,
    date,
    startTime: dated ? "" : localClock(start),
    endTime: dated ? "" : localClock(end),
    endDate: dated ? date : localIsoDate(end),
    eventTypeId: event.event_type_id,
    typeFilledName: null,
    allDay: eventTiming(event) === "all_day",
    timeTbd: eventTiming(event) === "time_tbd",
    lastDay: last && last !== date ? last : null,
    location: event.location ?? "",
    attendance,
    required: requiresAllInvited(attendance),
    repeat: repeatDraftFromRule(seriesRule),
    pointsInput: String(event.point_value ?? 0),
    description: event.description ?? "",
    tentative: event.is_tentative === true,
    showsIn: event.shows_in_channel_id ?? null,
    moreOpen: false,
    checkInOpens: String(checkInOpensMinutes(event.check_in_opens_minutes)),
    zoneName: event.check_in_zone_name ?? "",
    zone: storedZonePoints(event.check_in_zone),
  };
}

/** One thing Frapp Intelligence drafted for an event already on the calendar. */
export type EventFormDraftedChange = {
  field:
    "name" | "description" | "location" | "notes" | "start_time" | "end_time";
  /** What it will hold. */
  after: string | null;
  /** Notes only: what is added to the end of them. */
  added: string | null;
};

/**
 * Edit's draft with a drafted change laid over it, to be read and put right
 * before it is saved. Notes that are added to go on the end of the ones the
 * event has now.
 */
export function withEventFormChanges(
  draft: EventFormDraft,
  changes: readonly EventFormDraftedChange[],
  notesNow: string | null,
): EventFormDraft {
  return changes.reduce<EventFormDraft>((next, { field, after, added }) => {
    switch (field) {
      case "name":
      case "description":
      case "location":
        return { ...next, [field]: after ?? "" };
      case "notes":
        return {
          ...next,
          notes: added
            ? [notesNow?.trimEnd(), added].filter(Boolean).join("\n")
            : (after ?? ""),
        };
      case "start_time":
      case "end_time": {
        if (!after) return next;
        // Only a timed event is ever drafted another time.
        const at = new Date(after);
        return field === "start_time"
          ? { ...next, date: localIsoDate(at), startTime: localClock(at) }
          : { ...next, endDate: localIsoDate(at), endTime: localClock(at) };
      }
    }
  }, draft);
}

/** A stored zone's corners as the form types them (`storedZone`'s reading). */
function storedZonePoints(value: unknown): EventFormZonePoint[] {
  return storedZone(value).map((point) => ({
    lat: String(point.lat),
    lng: String(point.lng),
  }));
}

/** The zone's words, today's editor's (`event-editor-dialog.tsx`). */
export const EVENT_FORM_ZONE_WORDS = {
  incomplete:
    "A check-in zone must have at least 3 points, or be empty to clear it.",
  badPoint: (n: number) =>
    `Point ${n} needs a latitude from -90 to 90 and a longitude from -180 to 180.`,
} as const;

/**
 * The zone as typed, as the API takes it (`check_in_zone`): no corners is
 * no zone; otherwise every corner a real latitude and longitude, and at
 * least three. A blank row is skipped, as today's editor does.
 */
export function eventFormZone(
  points: readonly EventFormZonePoint[],
):
  | { ok: true; zone: { lat: number; lng: number }[] }
  | { ok: false; problem: string } {
  // Numbered by the row it is typed in, so the problem names the row on
  // screen even with a blank row above it.
  const rows = points
    .map((row, index) => ({ ...row, index }))
    .filter((p) => p.lat.trim() !== "" || p.lng.trim() !== "");
  if (rows.length === 0) return { ok: true, zone: [] };
  const zone: { lat: number; lng: number }[] = [];
  for (const row of rows) {
    const lat = Number(row.lat.trim());
    const lng = Number(row.lng.trim());
    if (
      row.lat.trim() === "" ||
      row.lng.trim() === "" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      return {
        ok: false,
        problem: EVENT_FORM_ZONE_WORDS.badPoint(row.index + 1),
      };
    }
    zone.push({ lat, lng });
  }
  if (zone.length < 3) {
    return { ok: false, problem: EVENT_FORM_ZONE_WORDS.incomplete };
  }
  return { ok: true, zone };
}

/**
 * A stored event as New event starts from it: who it asked, and with
 * `setsRequirements` false (no `events:update`) all of them optional, since
 * its maker can't make anyone required and the form draws no Required to
 * take it off (Create would refuse it).
 */
function eventFormCopyOf(
  event: EventEditStored,
  setsRequirements: boolean,
): EventFormDraft {
  const read = eventFormDraftOf(event, null);
  if (setsRequirements) return read;
  const { attendance } = read;
  if (!invited(attendance.everyone)) return withEventFormRequired(read, false);
  // Everyone's answer becomes theirs too, which must not read as following
  // Everyone: `withEventFormOff` says who does.
  const beside = eventFormWho(attendance).roles;
  return withEventFormRequired(
    { ...read, attendance: { ...attendance, off: beside } },
    false,
  );
}

/**
 * An event's Duplicate (#7897, today's `duplicateEventTemplate`): New event
 * filled in from it, as a one-time event, under its own key. One that has
 * already begun moves forward a week at a time until it starts ahead of
 * `now`, keeping its weekday, its times and how many days it runs, so
 * duplicating last Sunday's chapter gives next Sunday's.
 */
export function eventFormDraftDuplicate(
  event: EventEditStored,
  now: Date,
  /** Holds `events:update` ({@link eventFormCopyOf}). */
  setsRequirements = true,
): EventFormDraft {
  const draft = eventFormCopyOf(event, setsRequirements);
  const ahead = (date: string, time: string) => {
    if (draft.allDay || !time) return date >= localIsoDate(now);
    const at = localDateTimeToIso(date, time);
    return at !== null && new Date(at) > now;
  };
  if (ahead(draft.date, draft.startTime)) return draft;
  const from = eventDayNumber(draft.date);
  const today = eventDayNumber(localIsoDate(now));
  if (from === null || today === null) return draft;
  // The whole weeks between, then a week at a time until it is ahead (at
  // most two), so however old the event it lands on the next same weekday.
  const moveBy = (weeks: number) => {
    const date = addEventDays(draft.date, 7 * weeks);
    if (!date) return null;
    const next = withEventFormDate(draft, date);
    return {
      ...next,
      lastDay: draft.lastDay ? addEventDays(draft.lastDay, 7 * weeks) : null,
    };
  };
  let weeks = Math.max(0, Math.floor((today - from) / 7));
  for (let step = 0; step < 3; step++, weeks++) {
    const moved = moveBy(weeks);
    if (moved && ahead(moved.date, moved.startTime)) return moved;
  }
  return draft;
}

/**
 * "This time last year"'s Add to calendar (#3930, #7811): New event filled
 * in from last year's event as Duplicate fills it, then moved to the same
 * weekday this year (`sameWeekdayThisYear`, an all-day or time-TBD event by
 * its own days), with a year in its name moved on ("Winter Formal 2025"
 * becomes "Winter Formal 2026"). Today's phone form did the same
 * (`lastYearTemplate`).
 */
export function eventFormDraftLastYear(
  event: EventEditStored,
  now: Date,
  setsRequirements = true,
): EventFormDraft {
  const draft = eventFormCopyOf(event, setsRequirements);
  if (draft.allDay || draft.timeTbd) {
    const days = datedDaysThisYear(draft.date, draft.lastDay, now);
    if (!days) return draft;
    const moved = withEventFormDate(draft, days.startDate);
    const start = new Date(`${days.startDate}T12:00:00`);
    // Its year is its own day's, never the stored midnight's, which reads
    // as the day before west of where it was saved (#6098).
    const held = `${draft.date}T12:00:00`;
    return {
      ...moved,
      lastDay: days.lastDay,
      name: nameForThisYear(draft.name, held, start),
    };
  }
  const start = sameWeekdayThisYear(event.start_time, now);
  if (!start) return draft;
  return {
    ...withEventFormDate(draft, localIsoDate(start)),
    name: nameForThisYear(draft.name, event.start_time, start),
  };
}

/** An event an Ask card proposes, as the form reads it (`NewEventSuggestionDto`). */
export interface ProposedEventForForm {
  name: string;
  description?: string | null;
  location?: string | null;
  start_time: string;
  end_time: string;
  point_value: number | null;
  event_type_id?: string | null;
  is_mandatory: boolean;
  attendance?: EventAttendanceDraft | null;
  recurrence_rule?: string | null;
  timing?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  is_tentative?: boolean | null;
  calendar_only?: boolean | null;
}

/**
 * An Ask card's event as the form's draft, for its Edit (#7367, R15Ask
 * "Editing a card in place"): its days or times, who it invites, the type it
 * matched, its repeat, and its points, or the points typed into the card's
 * empty field when it had none (#5148), so Edit never makes something
 * Confirm wouldn't. A card with no invite list (one made before #5853)
 * invites everyone as `is_mandatory` says.
 */
export function eventFormDraftOfProposal(
  event: ProposedEventForForm,
  typedPoints: string,
): EventFormDraft {
  const attendance = event.attendance
    ? {
        ...attendanceToWire(event.attendance),
        calendar_only: event.attendance.calendarOnly === true,
      }
    : { is_mandatory: event.is_mandatory, others_invited: true };
  const draft = eventFormDraftOf(
    {
      name: event.name,
      start_time: event.start_time,
      end_time: event.end_time,
      location: event.location ?? null,
      description: event.description ?? null,
      point_value: event.point_value,
      attendance,
      event_type_id: event.event_type_id ?? null,
      timing: event.timing ?? null,
      start_date: event.start_date ?? null,
      end_date: event.end_date ?? null,
      is_tentative: event.is_tentative ?? null,
      calendar_only: event.calendar_only ?? null,
    },
    event.recurrence_rule ?? null,
  );
  // Typed as the card's field reads it: "1,000" is a thousand.
  return event.point_value === null
    ? { ...draft, pointsInput: typedPoints.trim().replace(/[,\s]/g, "") }
    : draft;
}

/**
 * The draft's shape: all day, Time TBD (a day with no time yet, #7897), or
 * timed.
 */
export function eventFormTiming(
  draft: Pick<EventFormDraft, "allDay"> & { timeTbd?: boolean },
): EventTiming {
  if (draft.allDay) return "all_day";
  return draft.timeTbd ? "time_tbd" : "timed";
}

/** Whether the draft is set by day, with no times: all day or Time TBD. */
export function eventFormDated(
  draft: Pick<EventFormDraft, "allDay" | "timeTbd">,
): boolean {
  return draft.allDay || draft.timeTbd;
}

/**
 * When's shape picked (#7897): Timed, All day or Time TBD, one of three as
 * today's editor offers. Time TBD is one day; All day keeps its last day.
 */
export function withEventFormTiming(
  draft: EventFormDraft,
  timing: EventTiming,
): EventFormDraft {
  return {
    ...draft,
    allDay: timing === "all_day",
    timeTbd: timing === "time_tbd",
    lastDay: timing === "all_day" ? draft.lastDay : null,
  };
}

/** When a timed event is. A council's event (#8909) moves its times alike. */
export type EventFormTimes = Pick<
  EventFormDraft,
  "date" | "endDate" | "startTime" | "endTime"
>;

/** The draft after its day moves: the end moves by as many days. */
export function withEventFormDate<Draft extends EventFormTimes>(
  draft: Draft,
  date: string,
): Draft {
  const from = eventDayNumber(draft.date);
  const to = eventDayNumber(date);
  const endDate =
    from !== null && to !== null
      ? (addEventDays(draft.endDate, to - from) ?? date)
      : date;
  return { ...draft, date, endDate };
}

/**
 * The draft after its start moves: an event that ends the day it starts
 * keeps its length, as the quick form's does; a longer one
 * keeps its end as set.
 */
export function withEventFormStart<Draft extends EventFormTimes>(
  draft: Draft,
  startTime: string,
): Draft {
  if (draft.endDate !== draft.date) return { ...draft, startTime };
  return {
    ...draft,
    startTime,
    endTime: eventEndFollowing(draft, startTime),
  };
}

/**
 * The draft after its end time is picked. On a one-day event an end at or
 * before the start is the next morning, as a calendar's end picker rolls
 * past midnight; an end after the start brings it back to the same day.
 */
export function withEventFormEnd<Draft extends EventFormTimes>(
  draft: Draft,
  endTime: string,
): Draft {
  const nextDay = addEventDays(draft.date, 1);
  const overnight = nextDay !== null && draft.endDate === nextDay;
  if (draft.endDate !== draft.date && !overnight) {
    return { ...draft, endTime };
  }
  const endDate =
    draft.startTime && endTime <= draft.startTime && nextDay
      ? nextDay
      : draft.date;
  return { ...draft, endTime, endDate };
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
 * else. Picking one sets its points and whether everyone must come (roles
 * and people already set apart stay, and an event for only some keeps its
 * list), and its name when the name is blank or still the last pick's. For
 * someone who can't make anyone required or attach points
 * (`setsRequirements` false, #3709) it only names the event.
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
    const { attendance } = draft;
    if (!attendance.calendarOnly && invited(attendance.everyone)) {
      // Whoever Everyone leaves out stays left out, and coming stays optional
      // for one invited beside them.
      next.attendance = withEveryone(
        attendance,
        type.is_mandatory ? "required" : "optional",
      );
      next.required = type.is_mandatory;
    }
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
  /** Role ids, tier entries or `NO_BASE_ROLE_ENTRY`, invited. */
  roles: string[];
  /** User ids invited one by one. */
  people: string[];
}

/**
 * The Who row's chips: Everyone while the chapter is invited, then each role
 * and person invited apart from it. A role left out isn't a chip: it is
 * under Not invited ({@link eventFormNotInvited}). On the calendar only it
 * reads Everyone, since the event shows to the chapter.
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
 * Not invited's entries (#8816): whom Everyone doesn't reach, whether the
 * chapter's Events switches or an officer left them out. Empty while
 * Everyone isn't in Who, since nobody is left out of a list of names, and on
 * the calendar only, where Who can't be changed.
 */
export function eventFormNotInvited(draft: EventFormDraft): string[] {
  const { attendance } = draft;
  if (!eventFormWhoEditable(draft) || !invited(attendance.everyone)) return [];
  return Object.entries(attendance.roles)
    .filter(([, status]) => !invited(status))
    .map(([id]) => id);
}

/**
 * Whom Everyone leaves out that this event invites anyway (#8816): their
 * chips beside Everyone. Empty while Everyone isn't in Who, where a role is
 * invited by name like any other.
 */
export function eventFormInvitedBeside(draft: EventFormDraft): string[] {
  const { attendance } = draft;
  if (!eventFormWhoEditable(draft) || !invited(attendance.everyone)) return [];
  return (attendance.off ?? []).filter((id) =>
    invited(attendance.roles[id] ?? "not_invited"),
  );
}

/**
 * Not invited's Invite: the role comes beside Everyone, and needn't come
 * whatever Required says, until someone chooses otherwise. Its chip's ×
 * ({@link withEventFormWhoRemoved}) leaves it out again.
 */
export function withEventFormInvited(
  draft: EventFormDraft,
  id: string,
): EventFormDraft {
  if (!eventFormNotInvited(draft).includes(id)) return draft;
  return { ...draft, attendance: withRole(draft.attendance, id, "optional") };
}

/** The status Required gives a pick. */
const statusOf = (draft: Pick<EventFormDraft, "required">) =>
  draft.required ? ("required" as const) : ("optional" as const);

/**
 * Whether Who can be changed: not on the calendar only, where nobody comes
 * and the API takes no list of who is invited (only who is left out).
 */
export function eventFormWhoEditable(draft: EventFormDraft): boolean {
  return draft.attendance.calendarOnly !== true;
}

/** One invited entry as Required's chooser lists it. */
export interface EventFormRequiredEntry {
  kind: "everyone" | "role" | "person";
  /** The role, tier entry or user id; absent for Everyone. */
  id?: string;
  required: boolean;
}

/**
 * Who is invited, each with whether they must come (#7897), as today's
 * attendance editor sets it per role, tier and person: Everyone first, then
 * the roles, then the people. Empty on the calendar only.
 */
export function eventFormRequiredEntries(
  draft: EventFormDraft,
): EventFormRequiredEntry[] {
  const { attendance } = draft;
  if (attendance.calendarOnly) return [];
  const entries: EventFormRequiredEntry[] = [];
  if (invited(attendance.everyone)) {
    entries.push({
      kind: "everyone",
      required: attendance.everyone === "required",
    });
  }
  for (const [id, status] of Object.entries(attendance.roles)) {
    if (invited(status)) {
      entries.push({ kind: "role", id, required: status === "required" });
    }
  }
  for (const [id, status] of Object.entries(attendance.people ?? {})) {
    if (invited(status)) {
      entries.push({ kind: "person", id, required: status === "required" });
    }
  }
  return entries;
}

const someRequired = (entries: readonly EventFormRequiredEntry[]): boolean =>
  entries.some((entry) => entry.required) &&
  entries.some((entry) => !entry.required);

/**
 * Whether some invited must come and others needn't (#7897): Required then
 * says who must.
 */
export function eventFormRequiredPartly(draft: EventFormDraft): boolean {
  return someRequired(eventFormRequiredEntries(draft));
}

/**
 * Whether that is a rule someone made per role or person, so Required's
 * switch isn't drawn and one press can't flatten it. Someone invited beside
 * Everyone needn't come whatever the switch says (#8816), so they alone
 * don't make one: the switch that made Everyone required stays to undo it.
 */
export function eventFormRequiredMixed(draft: EventFormDraft): boolean {
  return someRequired(
    eventFormRequiredEntries(draft).filter(
      ({ kind, id }) =>
        kind !== "role" || !id || !optionalBeside(draft.attendance, id),
    ),
  );
}

/**
 * One invited entry made required or optional from Required's chooser,
 * leaving every other entry as it was. The switch then reads whether all
 * are required.
 */
export function withEventFormEntryRequired(
  draft: EventFormDraft,
  entry: Pick<EventFormRequiredEntry, "kind" | "id">,
  required: boolean,
): EventFormDraft {
  const { attendance } = draft;
  if (attendance.calendarOnly) return draft;
  const status: EventAttendanceStatus = required ? "required" : "optional";
  let next: EventAttendanceDraft = attendance;
  if (entry.kind === "everyone") {
    if (!invited(attendance.everyone)) return draft;
    // Set directly: `withEveryone` drops a role that now matches it, which
    // would lose that role's own answer when Everyone is changed back.
    next = { ...attendance, everyone: status };
  } else if (entry.id) {
    const key = entry.kind === "role" ? "roles" : "people";
    const entries = attendance[key] ?? {};
    if (!invited(entries[entry.id] ?? "not_invited")) return draft;
    next = { ...attendance, [key]: { ...entries, [entry.id]: status } };
  }
  return { ...draft, attendance: next, required: requiresAllInvited(next) };
}

/**
 * Required turned on or off: every invited entry follows it, but for one
 * invited beside Everyone, which is asked the same whether Invite or
 * Required was pressed first.
 */
export function withEventFormRequired(
  draft: EventFormDraft,
  required: boolean,
): EventFormDraft {
  if (draft.attendance.calendarOnly) return draft;
  const status: EventAttendanceStatus = required ? "required" : "optional";
  const { attendance } = draft;
  const follow = (
    entries: Record<string, EventAttendanceStatus>,
    keeps: (id: string) => boolean = () => false,
  ) =>
    Object.fromEntries(
      Object.entries(entries).map(([id, s]) => [
        id,
        invited(s) && !keeps(id) ? status : s,
      ]),
    );
  return {
    ...draft,
    required,
    attendance: withEveryone(
      {
        ...attendance,
        roles: follow(attendance.roles, (id) => optionalBeside(attendance, id)),
        people: follow(attendance.people ?? {}),
      },
      invited(attendance.everyone) ? status : "not_invited",
    ),
  };
}

/**
 * The draft for only who is named: the chapter's default leaves, and with it
 * whoever it left out; each entry already named keeps its answer.
 */
function withoutEveryone(
  attendance: EventAttendanceDraft,
): EventAttendanceDraft {
  return {
    ...attendance,
    everyone: "not_invited",
    roles: Object.fromEntries(
      Object.entries(attendance.roles).filter(
        ([id, status]) => invited(status) || !attendance.off?.includes(id),
      ),
    ),
  };
}

/**
 * A role or person added from Add people or roles, as Required says. Naming
 * someone narrows the event to who is named, so Everyone goes, as a guest
 * list does; adding Everyone back invites the chapter again.
 */
export function withEventFormWhoAdded(
  draft: EventFormDraft,
  kind: "role" | "person",
  id: string,
): EventFormDraft {
  if (!eventFormWhoEditable(draft)) return draft;
  const { attendance } = draft;
  const narrowed = withoutEveryone(attendance);
  const status = statusOf(draft);
  return {
    ...draft,
    attendance:
      kind === "role"
        ? { ...narrowed, roles: { ...narrowed.roles, [id]: status } }
        : {
            ...narrowed,
            people: { ...(attendance.people ?? {}), [id]: status },
          },
  };
}

/** Everyone's chip added back: the chapter is invited, as Required says. */
export function withEventFormEveryone(draft: EventFormDraft): EventFormDraft {
  if (!eventFormWhoEditable(draft) || invited(draft.attendance.everyone)) {
    return draft;
  }
  return {
    ...draft,
    attendance: withEveryone(draft.attendance, statusOf(draft)),
  };
}

/**
 * A chip's ×: Everyone, a role or a person comes off Who. A role Everyone
 * leaves out goes back under Not invited.
 */
export function withEventFormWhoRemoved(
  draft: EventFormDraft,
  kind: "everyone" | "role" | "person",
  id?: string,
): EventFormDraft {
  if (!eventFormWhoEditable(draft)) return draft;
  const { attendance } = draft;
  if (kind === "everyone") {
    return withWho(draft, withoutEveryone(attendance));
  }
  if (!id) return draft;
  if (kind === "role") {
    return withWho(draft, withRole(attendance, id, null));
  }
  const people = { ...(attendance.people ?? {}) };
  delete people[id];
  return withWho(draft, { ...attendance, people });
}

/**
 * More options' On the calendar only: nobody comes, so nobody is marked,
 * and Who reads Everyone. Turned off, the chapter is invited again as
 * Required says, and whoever was left out stays left out.
 */
export function withEventFormCalendarOnly(
  draft: EventFormDraft,
  on: boolean,
): EventFormDraft {
  const { attendance } = draft;
  if (on) {
    return { ...draft, attendance: attendanceOnCalendarOnly(attendance) };
  }
  if (!attendance.calendarOnly) return draft;
  return {
    ...draft,
    attendance: withEveryone(
      { ...attendance, calendarOnly: false },
      statusOf(draft),
    ),
  };
}

/** The form's words for what it still needs, and the series question. */
export const EVENT_FORM_WORDS = {
  needsName: EVENT_QUICK_PROBLEMS.name,
  needsTime: EVENT_QUICK_PROBLEMS.time,
  endsFirst: EVENT_QUICK_PROBLEMS.endsFirst,
  /** Create's hover words while it waits: a name each, not the step. */
  nameNeeded: "Name needed",
  timeNeeded: "Time needed",
  nameTooLong: tooLongRefusal("the event's name", EVENT_NAME_MAX_LENGTH),
  whereTooLong: tooLongRefusal("where it is", EVENT_LOCATION_MAX_LENGTH),
  detailsTooLong: tooLongRefusal("the details", EVENT_DESCRIPTION_MAX_LENGTH),
  startPassed: "That start has already passed",
  needsWho: "Choose who it's for",
  onlyOfficersRequire: "Only officers who manage events can make one required",
  /**
   * A maker's edit of their event once an officer gave it points or made
   * people required: who it reaches is the officer's now.
   */
  officerSetWho: "Only officers who manage events can change this",
  points: POINTS_INPUT_PROBLEM,
  checkInOpens: CHECK_IN_OPENS_ERROR,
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
  return eventFormDated(draft) || (!!draft.startTime && !!draft.endTime);
}

/** The create body a draft makes: `POST /v1/events`'s. */
export interface EventFormBody {
  name: string;
  start_time?: string;
  end_time?: string;
  timing?: "all_day" | "time_tbd";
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
  no_base_role?: EventAttendanceStatus;
  required_user_ids?: string[];
  optional_user_ids?: string[];
  excluded_user_ids?: string[];
  recurrence_rule?: string;
  event_type_id?: string;
  shows_in_channel_id?: string;
  check_in_opens_minutes?: number;
  check_in_zone?: { lat: number; lng: number }[];
  check_in_zone_name?: string;
}

/** Which row a problem belongs under. */
export type EventFormField =
  | "name"
  | "when"
  | "repeat"
  | "where"
  | "who"
  | "points"
  | "details"
  | "checkIn";

export type EventFormCheck<T> =
  | { ok: true; value: T }
  | { ok: false; field: EventFormField; problem: string };

export interface EventFormCheckOptions {
  now: Date;
  /** Holds `events:update` (#3709): may require people and give points. */
  setsRequirements: boolean;
  /**
   * The event an edit changes, as stored (`eventFormSave` passes it). For a
   * maker without `events:update` (Paul, 2026-12-16) a rule an officer set
   * is checked as a change: kept as it is, it saves; changed, it is
   * refused as the API's `creatorEditRefusal` would.
   */
  stored?: Pick<EventEditStored, "attendance" | "point_value">;
}

/** The draft's start and end as instants, or what is wrong with them. */
function timesOf(
  draft: EventFormDraft,
): EventFormCheck<{ start: Date; end: Date }> {
  if (eventFormDated(draft)) {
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
    ? localDateTimeToIso(draft.endDate || draft.date, draft.endTime)
    : null;
  if (!start || !end) {
    return { ok: false, field: "when", problem: EVENT_FORM_WORDS.needsTime };
  }
  if (new Date(end).getTime() <= new Date(start).getTime()) {
    return { ok: false, field: "when", problem: EVENT_FORM_WORDS.endsFirst };
  }
  return { ok: true, value: { start: new Date(start), end: new Date(end) } };
}

/** The checks a create and an edit share, in the board's order. */
function checkShared(
  draft: EventFormDraft,
  { setsRequirements, stored }: EventFormCheckOptions,
  repeatOf: (start: Date) => RepeatRuleResult,
): EventFormCheck<{
  name: string;
  start: Date;
  end: Date;
  rule: string | null;
  points: number | null;
  checkIn: EventFormCheckIn | null;
}> {
  const name = draft.name.trim();
  if (!name) {
    return { ok: false, field: "name", problem: EVENT_FORM_WORDS.needsName };
  }
  if (name.length > EVENT_NAME_MAX_LENGTH) {
    return { ok: false, field: "name", problem: EVENT_FORM_WORDS.nameTooLong };
  }
  const times = timesOf(draft);
  if (!times.ok) return times;
  const { start, end } = times.value;
  if (eventFormDated(draft)) {
    const problem = eventDatesProblem(
      eventFormTiming(draft),
      draft.date,
      draft.allDay ? draft.lastDay : null,
    );
    if (problem) return { ok: false, field: "when", problem };
  }
  // A repeating event stays timed (#6098): a dated one sends no rule.
  const repeat = eventFormDated(draft)
    ? ({ ok: true, rule: null } as const)
    : repeatOf(start);
  if (!repeat.ok) return { ok: false, field: "repeat", problem: repeat.error };
  if (draft.location.trim().length > EVENT_LOCATION_MAX_LENGTH) {
    return {
      ok: false,
      field: "where",
      problem: EVENT_FORM_WORDS.whereTooLong,
    };
  }
  const wire = attendanceToWire(draft.attendance);
  if (attendanceInvitesNobody(wire)) {
    return { ok: false, field: "who", problem: EVENT_FORM_WORDS.needsWho };
  }
  const calendarOnly = draft.attendance.calendarOnly === true;
  if (
    !setsRequirements &&
    stored &&
    eventCarriesOfficerSettings({
      ...stored.attendance,
      point_value: stored.point_value,
    })
  ) {
    // An officer's rule on the maker's event: theirs to keep, not change.
    if (!eventEditKeepsAttendance(wire, calendarOnly, stored.attendance)) {
      return {
        ok: false,
        field: "who",
        problem: EVENT_FORM_WORDS.officerSetWho,
      };
    }
  } else if (!setsRequirements && eventRequiresAnyone(wire)) {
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
    points = pointsFromInput(draft.pointsInput);
    if (points === null) {
      return { ok: false, field: "points", problem: EVENT_FORM_WORDS.points };
    }
  }
  if (draft.description.trim().length > EVENT_DESCRIPTION_MAX_LENGTH) {
    return {
      ok: false,
      field: "details",
      problem: EVENT_FORM_WORDS.detailsTooLong,
    };
  }
  const checkIn = checkInOf(draft, takes);
  if (!checkIn.ok) return checkIn;
  return {
    ok: true,
    value: {
      name,
      start,
      end,
      rule: repeat.rule,
      points,
      checkIn: checkIn.value,
    },
  };
}

/** What More options' Check-in rows send, or `null` when they aren't drawn. */
interface EventFormCheckIn {
  opensMinutes: number;
  zone: { lat: number; lng: number }[];
  zoneName: string;
}

/**
 * Check-in opens and the zone (#7897), on an event that takes attendance.
 * Whoever may save the form may set them: the create route takes them from
 * an `events:create` holder (only points and Required need `events:update`),
 * and Edit is `events:update`'s.
 */
function checkInOf(
  draft: EventFormDraft,
  drawn: boolean,
): EventFormCheck<EventFormCheckIn | null> {
  if (!drawn) return { ok: true, value: null };
  const opensMinutes = parseCheckInOpens(draft.checkInOpens);
  if (opensMinutes === null) {
    return {
      ok: false,
      field: "checkIn",
      problem: EVENT_FORM_WORDS.checkInOpens,
    };
  }
  const zone = eventFormZone(draft.zone);
  if (!zone.ok) return { ok: false, field: "checkIn", problem: zone.problem };
  return {
    ok: true,
    value: {
      opensMinutes,
      zone: zone.zone,
      zoneName: zone.zone.length > 0 ? draft.zoneName.trim() : "",
    },
  };
}

/**
 * The draft as a create body, or the first thing wrong with it, with the row
 * to say it under. A new event can't start in the past: one made after it
 * ended would drop off Calendar on save, and a required one would mark the
 * chapter absent. An all-day event made today is fine all day.
 */
export function checkEventForm(
  draft: EventFormDraft,
  options: EventFormCheckOptions,
): EventFormCheck<EventFormBody> {
  const checked = checkShared(draft, options, (start) =>
    repeatRuleOf(draft.repeat, start),
  );
  if (!checked.ok) return checked;
  const { name, start, end, rule, points, checkIn } = checked.value;
  const passed = eventFormDated(draft)
    ? draft.date < localIsoDate(options.now)
    : start < options.now;
  if (passed) {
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
  } else if (draft.timeTbd) {
    body.timing = "time_tbd";
    body.start_date = draft.date;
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
  // The API leaves members with no base role out by itself, so they go only
  // when invited.
  if (wire.no_base_role && invited(wire.no_base_role)) {
    body.no_base_role = wire.no_base_role;
  }
  Object.assign(body, peopleForCreate(wire));
  const location = draft.location.trim();
  if (location) body.location = location;
  const description = draft.description.trim();
  if (description) body.description = description;
  if (rule) body.recurrence_rule = rule;
  if (draft.eventTypeId) body.event_type_id = draft.eventTypeId;
  if (draft.showsIn) body.shows_in_channel_id = draft.showsIn;
  // Sent only when it differs from what the API would set, so a plain event
  // still creates against an API that predates them.
  if (checkIn) {
    if (checkIn.opensMinutes !== DEFAULT_CHECK_IN_OPENS_MINUTES) {
      body.check_in_opens_minutes = checkIn.opensMinutes;
    }
    if (checkIn.zone.length > 0) {
      body.check_in_zone = checkIn.zone;
      if (checkIn.zoneName) body.check_in_zone_name = checkIn.zoneName;
    }
  }
  return { ok: true, value: body };
}

/**
 * The draft as an edit's values, for `eventEditPatch` in `@repo/validation`
 * to turn into only what changed: a field the form doesn't draw (the
 * agenda, notes nothing drafted) is never sent, so
 * an edit can't wipe it. `series` is the series a Repeat change applies to
 * (`repeatEditSeriesOf`), for every event, a one-time one included: it is
 * what refuses a started event beginning a series, and anchors a change on
 * a later meeting to the series. An edit may keep a start that has passed;
 * the server decides what a started event takes.
 */
export function eventFormEditValues(
  draft: EventFormDraft,
  options: EventFormCheckOptions & { series: RepeatEditSeries },
): EventFormCheck<EventEditValues> {
  const checked = checkShared(draft, options, () =>
    repeatRuleForEdit(draft.repeat, options.series),
  );
  if (!checked.ok) return checked;
  const { name, start, end, rule, points, checkIn } = checked.value;
  const values: EventEditValues = {
    name,
    timing: eventFormTiming(draft),
    is_tentative: draft.tentative,
    calendar_only: draft.attendance.calendarOnly === true,
    location: draft.location,
    description: draft.description,
    attendance: attendanceToWire(draft.attendance),
    event_type_id: draft.eventTypeId,
    shows_in_channel_id: draft.showsIn,
    notes: draft.notes,
  };
  if (eventFormDated(draft)) {
    values.start_date = draft.date;
    values.end_date =
      draft.allDay && draft.lastDay && draft.lastDay !== draft.date
        ? draft.lastDay
        : null;
  } else {
    values.start = start;
    values.end = end;
    values.recurrence_rule = rule;
  }
  if (points !== null) values.point_value = points;
  if (checkIn) {
    values.check_in_opens_minutes = checkIn.opensMinutes;
    values.check_in_zone = checkIn.zone;
    values.check_in_zone_name = checkIn.zoneName;
  }
  return { ok: true, value: values };
}

/**
 * The line under "Change which events?": "Chapter repeats every Sunday."
 * (R15Calendar), from the series as the form shows it.
 */
export function eventFormSeriesLine(draft: EventFormDraft): string {
  const name = draft.name.trim() || "This event";
  const start = localDateTimeToIso(draft.date, draft.startTime || "00:00");
  if (!start || draft.repeat.preset === "NONE") return `${name} repeats.`;
  const summary = repeatSummary(draft.repeat, new Date(start));
  return `${name} repeats ${midSentence(summary)}.`;
}

/** What saving Edit does, decided before anything is sent. */
export type EventFormSave =
  | { kind: "refused"; field: EventFormField; problem: string }
  /** Nothing changed: the form closes and nobody is told. */
  | { kind: "unchanged" }
  /** One save can't carry it (`saveConflictFor`): said under When. */
  | { kind: "conflict"; problem: string }
  /**
   * What to send. `ask` puts "Change which events?" first, whose two
   * choices are the server's `instance` and `series`.
   */
  | { kind: "save"; scope: EventEditScope | "ask"; patch: EventEditPatch };

/**
 * Edit's save (R15Calendar): the draft's values as only what changed
 * (`eventEditPatch`), then whether it goes to this event, to every upcoming
 * one, or asks (`saveScopeFor`). Web's pane and the phone's screen both
 * call it, then send `saveRequestFor(target, patch, scope)`.
 */
export function eventFormSave(
  target: EventEditTarget<SeriesEventFields & EventEditStored>,
  draft: EventFormDraft,
  options: EventFormCheckOptions,
): EventFormSave {
  const start = eventFormDated(draft)
    ? null
    : draft.startTime
      ? localDateTimeToIso(draft.date, draft.startTime)
      : null;
  const series = repeatEditSeriesOf(
    target,
    start ? new Date(start) : new Date(target.event.start_time),
    options.now,
  );
  const values = eventFormEditValues(draft, {
    ...options,
    series,
    stored: target.event,
  });
  if (!values.ok) return { kind: "refused", ...values };
  const patch = eventEditPatch(target.event, target.seriesRule, values.value);
  if (isEmptyEventPatch(patch)) return { kind: "unchanged" };
  const conflict = saveConflictFor(target, patch);
  if (conflict) return { kind: "conflict", problem: conflict };
  const scope = saveScopeFor(target, patch, options.now);
  return {
    kind: "save",
    // Each meeting keeps notes of its own, so they never go to every one.
    scope: scope === "ask" && patch.notes !== undefined ? "instance" : scope,
    patch,
  };
}

/**
 * Whether a new event made from a conversation can post its card there:
 * `card`, or `notPostable` when it is made without one. A card is a snapshot
 * of start and end times, which an all-day or calendar-only event would
 * misstate, so the API refuses one and none is asked for. An event that
 * leaves people out still gets one: it goes as its record mention, which
 * each reader names only if the event shows itself to them (#8279).
 */
export function eventFormCardFor(body: EventFormBody): "card" | "notPostable" {
  if (body.timing !== undefined || body.calendar_only === true) {
    return "notPostable";
  }
  return "card";
}

/** What New event says once an event made from chat has no card there. */
export function eventFormNoCardLine(name: string): string {
  return `${name} is on the calendar.`;
}

const whoWithCount = (name: string, count: number | null) =>
  count === null ? name : `${name} ${count}`;

/**
 * The words New event and Edit show, in R15Calendar's order, so web's pane
 * and the phone's screen read alike.
 */
export const EVENT_FORM_LABELS = {
  newTitle: "New event",
  editTitle: "Edit event",
  create: "Create",
  save: "Save",
  name: "Event name",
  types: "Event type",
  when: "When",
  starts: "Starts",
  ends: "Ends",
  day: "Day",
  lastDay: "Last day",
  to: "to",
  allDay: "All day",
  /** When's three shapes (#7897), as today's editor offers them. */
  timing: "Timing",
  timed: "Timed",
  timeTbd: "Time TBD",
  repeats: "Repeats",
  where: "Where",
  wherePlaceholder: "Add a place",
  who: "Who",
  everyone: (count: number | null) => whoWithCount("Everyone", count),
  /** One Who chip or Not invited line, with how many it reaches. */
  whoCount: whoWithCount,
  addWho: "Add people or roles",
  addEveryone: "Add everyone",
  removeWho: (name: string) => `Remove ${name}`,
  calendarOnlyWho: "Everyone sees it on the calendar",
  /** Whom Everyone leaves out (#8816), each with its Invite. */
  notInvited: EVENT_ATTENDANCE_LABELS.not_invited,
  invite: "Invite",
  /** One of them once invited, on the phone's list. */
  invited: "Invited",
  inviteWho: (name: string) => `Invite ${name}`,
  required: "Required",
  /** Required's chooser (#7897): who must come, entry by entry. */
  chooseRequired: "Choose who must come",
  requiredSome: (names: string) => `Required for ${names}`,
  /** The chapter's word for points (#7551): "Merits for coming". */
  points: (words: PointWords) => `${raised(words.points)} for coming`,
  details: "Details",
  detailsPlaceholder: "Add details",
  none: "None",
  moreOptions: "More options",
  fewerOptions: "Fewer options",
  tentative: "Might not happen",
  showsIn: "Shows in",
  showsInAuto: "The channel for who's invited",
  calendarOnly: "Show on the calendar only",
  /** More options' Check-in rows (#7897), today's editor's. */
  checkInOpens: "Check-in opens, minutes early",
  zone: "Check-in zone",
  zoneNote: "Optional. Members must be inside it to check in.",
  zoneName: "Zone name",
  zoneLat: (n: number) => `Point ${n} latitude`,
  zoneLng: (n: number) => `Point ${n} longitude`,
  addZonePoint: "Add a point",
  removeZonePoint: (n: number) => `Remove point ${n}`,
  findTime: "Find a time instead",
  /** Said once an edit lands. */
  saved: "Saved",
  created: (name: string) => `${name} is on the calendar`,
  cantOpen: "Couldn't open this event",
  opening: "Opening the event",
  seriesRefused: SERIES_SCOPE_COPY.seriesRefused,
  /** An edit the server refused. */
  cantSave:
    "That change can't be saved. Check the times and try something else.",
  /** An edit that failed on the way, or one no word here fits better. */
  notSaved: "That change wasn't saved.",
} as const;

/**
 * What a link hands New event as it opens it (a posted meeting's Coming up
 * date's Add to Calendar, #7280): its name, which no address carries. The
 * day rides in the address (`?new=1&day=`). Read, not taken, so a render
 * twice over reads it twice; the next hand-off replaces it, and the form
 * lets it go once it posts or closes.
 */
let handedPrefill: { name: string; date: string } | null = null;

export function handEventFormPrefill(
  prefill: { name: string; date: string } | null,
): void {
  handedPrefill = prefill;
}

/** The handed name, when it was handed for this day. */
export function handedEventFormName(date: string | null): string | undefined {
  return handedPrefill && handedPrefill.date === date
    ? handedPrefill.name
    : undefined;
}

/** Why Create can't be pressed yet, or `null`: a name first, then a time. */
export function eventFormUnmet(draft: EventFormDraft): string | null {
  if (eventFormReady(draft)) return null;
  return draft.name.trim()
    ? EVENT_FORM_WORDS.timeNeeded
    : EVENT_FORM_WORDS.nameNeeded;
}

/**
 * Where a form opened from Calendar keeps its draft (`useCreateDraft`'s
 * conversation key): by chapter, so switching chapters on the phone, which
 * keeps the app's memory, never opens one chapter's roles and people in
 * another's form, and by the day it was opened for, so a form never opens on
 * what was typed for another day. One Add to Calendar handed a name to
 * (`named`) keeps its own, so a kept blank New event never hides the name.
 */
export function calendarFormKey(
  chapterId: string | null | undefined,
  day?: string | null,
  named = false,
): string {
  const base = `calendar:${chapterId ?? ""}`;
  return day ? `${base}:${named ? "add:" : ""}${day}` : base;
}

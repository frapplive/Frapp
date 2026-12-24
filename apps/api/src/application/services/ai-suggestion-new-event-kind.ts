import { Injectable } from '@nestjs/common';
import {
  DISPLAY_NAME_MAX_LENGTH,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  MAX_REPEAT_RULE_LENGTH,
  eventDatesProblem,
  isEventTiming,
  type EventTiming,
  EVENT_ATTENDANCE_STATUSES,
  POINTS_ADJUSTMENT_MAX,
  eventOthersInvited,
  attendanceOnCalendarOnly,
  attendanceToWire,
  isRepeatRule,
  type EventAttendanceDraft,
  type EventAttendanceStatus,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type { AiSuggestionPayload } from '#domain/entities/ai-suggestion.entity';
import type {
  ChangeFieldSpec,
  ChangeView,
} from '#domain/utils/ai-suggestion-changes';
import type { Event } from '#domain/entities/event.entity';
import type {
  AiSuggestionChangeLog,
  AiSuggestionCommitResult,
  AiSuggestionKindHandler,
} from './ai-suggestion-kinds';
import { EventService } from './event.service';
import { EventTypeService } from './event-type.service';
import { RbacService } from './rbac.service';
import { validTimeZone } from '#domain/utils/zoned-time';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';

/** An event proposal is stale by the next day (the acting agent, #718). */
const NEW_EVENT_SUGGESTION_EXPIRY_DAYS = 1;
/** Longer than any ISO 8601 instant, so a model's essay is not one. */
const INSTANT_MAX_LENGTH = 40;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A proposed event, as stored and as listed: one event, or a series when the
 * member asked for one ("every Sunday at 6:48"), with who it invites by role
 * and tier (#5853). A check-in zone and anything else the card does not show
 * are set in the event form, which the card's Edit opens (#5117).
 */
export interface NewEventSuggestionPayload {
  name: string;
  description: string | null;
  location: string | null;
  start_time: string;
  end_time: string;
  /**
   * Points for coming. Null when the member did not say and nothing could
   * be copied: the card asks for them, and accepting waits for them.
   */
  point_value: number | null;
  /**
   * Where points the member did not say were copied from, for the card's
   * line under them ("From your Chapter meeting event type"). Null when
   * they were said, or are still missing.
   */
  points_from: NewEventPointsFrom | null;
  /** The chapter's event type the event is one of, when one matched. */
  event_type_id: string | null;
  is_mandatory: boolean;
  /**
   * Who it invites, as the event form's draft: the default for everyone and
   * each role (by id) or tier (`tier:<id>`) set apart from it, as
   * `attendanceByRole` leaves it. Null on a
   * card saved before #5853, which invites everyone as `is_mandatory` says.
   */
  attendance: EventAttendanceDraft | null;
  /**
   * The card's one line for it ("Cabinet required, nobody else invited"),
   * written with the chapter's names when the card was made.
   */
  attendance_line: string | null;
  /**
   * Who the roles and tiers bring in, as people (#6359): "3 required: Alex
   * Kim, Jordan Pike, Sam Lee". Null when the line names everyone set apart,
   * or on a card made before it.
   */
  invitees_line: string | null;
  /** The earlier event the list was copied from, when nobody chose one. */
  attendance_from: NewEventPointsFrom | null;
  /**
   * The repeat the series is made with (`packages/validation` recurrence
   * format), or null for one event.
   */
  recurrence_rule: string | null;
  /**
   * How it happens (#6099): at a time, all day, or on a day whose time is
   * TBD. `timed` on a card made before it. A dated one's `start_time` and
   * `end_time` are the member's midnights around its days, as
   * `POST /v1/events` stores them; the card draws its days.
   */
  timing: EventTiming;
  /** A dated event's first day, `YYYY-MM-DD`; null when timed. */
  start_date: string | null;
  /** A dated event's last day (its first for one day); null when timed. */
  end_date: string | null;
  /** The source hedges: it might not happen (`is_tentative`). */
  is_tentative: boolean;
  /** Information only: on the calendar, nobody attends (`calendar_only`). */
  calendar_only: boolean;
  /**
   * A timed event the source gave no end for: `end_time` is an hour after
   * the start, and the card says it was not given (#6099).
   */
  end_guessed: boolean;
  /**
   * The zone a dated event's days are midnights in: the asking member's.
   * Confirm creates it in that zone. Null on a card made before #6099.
   */
  time_zone: string | null;
}

interface NewEventPointsFrom {
  /** The chapter's event type of that name, or its last event of that name. */
  kind: 'type' | 'event';
  name: string;
}

function pointsFromOrNull(value: unknown): NewEventPointsFrom | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const from = value as Record<string, unknown>;
  const name = text(from.name, EVENT_NAME_MAX_LENGTH);
  return (from.kind === 'type' || from.kind === 'event') && name
    ? { kind: from.kind, name }
    : null;
}

/** Roles and tiers one card may set apart. */
const ATTENDANCE_ENTRIES_MAX = 100;
/** A role id, or a tier as `tier:<id>` (#5870). */
const ATTENDANCE_KEY =
  /^(tier:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ATTENDANCE_LINE_MAX = 300;
/** Names `invitees_line` lists for each answer before it says "+N" (#6359). */
export const INVITEES_SHOWN = 12;
/**
 * `invitees_line` at its longest: two answers of `INVITEES_SHOWN` names at
 * their longest, each with ", ", and each answer's count, label and "+N".
 */
const INVITEES_LINE_MAX =
  2 * (INVITEES_SHOWN * (DISPLAY_NAME_MAX_LENGTH + 2) + 40);
/** A person an invite names one by one (#6304): a `users.id`. */
const PERSON_KEY =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function statusOrNull(value: unknown): EventAttendanceStatus | null {
  return (EVENT_ATTENDANCE_STATUSES as readonly unknown[]).includes(value)
    ? (value as EventAttendanceStatus)
    : null;
}

/** A stored or proposed invite list, keeping only well-formed entries. */
function attendanceOrNull(value: unknown): EventAttendanceDraft | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const everyone = statusOrNull(raw.everyone);
  if (!everyone) return null;
  // Roles invited though everyone leaves them out (#8816): each keeps its
  // answer even when it matches everyone's.
  const off = Array.isArray(raw.off)
    ? raw.off
        .slice(0, ATTENDANCE_ENTRIES_MAX)
        .filter((id): id is string => typeof id === 'string' && UUID.test(id))
        .map((id) => id.toLowerCase())
    : [];
  const roles: Record<string, EventAttendanceStatus> = {};
  if (raw.roles && typeof raw.roles === 'object' && !Array.isArray(raw.roles)) {
    for (const [key, status] of Object.entries(
      raw.roles as Record<string, unknown>,
    ).slice(0, ATTENDANCE_ENTRIES_MAX)) {
      const read = statusOrNull(status);
      const id = key.toLowerCase();
      if (
        read &&
        (read !== everyone || off.includes(id)) &&
        ATTENDANCE_KEY.test(key)
      ) {
        roles[id] = read;
      }
    }
  }
  // People named one by one (#6304), by `users.id`.
  const people: Record<string, EventAttendanceStatus> = {};
  if (
    raw.people &&
    typeof raw.people === 'object' &&
    !Array.isArray(raw.people)
  ) {
    for (const [key, status] of Object.entries(
      raw.people as Record<string, unknown>,
    ).slice(0, ATTENDANCE_ENTRIES_MAX)) {
      const read = statusOrNull(status);
      if (read && PERSON_KEY.test(key)) people[key.toLowerCase()] = read;
    }
  }
  const draft: EventAttendanceDraft = {
    everyone,
    ...(off.length > 0 ? { off } : {}),
    roles,
    people,
  };
  // On the calendar only (#6099): nobody attends, so only Not invited holds.
  return raw.calendarOnly === true ? attendanceOnCalendarOnly(draft) : draft;
}

function idOrNull(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value : null;
}

/**
 * The event the member made from this proposal in the ordinary event form
 * (the card's Edit), set by their accept and never by a proposal: accepting
 * then records it and makes nothing.
 */
function madeEventIdOf(payload: AiSuggestionPayload): string | null {
  return typeof payload.event_id === 'string' && UUID.test(payload.event_id)
    ? payload.event_id
    : null;
}

function ruleOrNull(value: unknown): string | null {
  return typeof value === 'string' &&
    value.length <= MAX_REPEAT_RULE_LENGTH &&
    isRepeatRule(value)
    ? value
    : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function dayOrNull(value: unknown): string | null {
  return typeof value === 'string' && DAY.test(value) ? value : null;
}

/** An IANA zone name as stored, or null. */
function zoneOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  return validTimeZone(value) === value ? value : null;
}

/**
 * The timing fields, consistent: a dated shape keeps only real days that
 * `eventDatesProblem` accepts, and anything else reads as timed.
 */
function shapeOf(
  input: Record<string, unknown>,
): Pick<NewEventSuggestionPayload, 'timing' | 'start_date' | 'end_date'> {
  const timing = isEventTiming(input.timing) ? input.timing : 'timed';
  if (timing === 'timed') {
    return { timing, start_date: null, end_date: null };
  }
  const start = dayOrNull(input.start_date);
  const end = dayOrNull(input.end_date) ?? start;
  if (!start || !end || eventDatesProblem(timing, start, end)) {
    return { timing: 'timed', start_date: null, end_date: null };
  }
  return { timing, start_date: start, end_date: end };
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? trimmed.slice(0, max).trimEnd() : trimmed;
}

function instantOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > INSTANT_MAX_LENGTH) {
    return null;
  }
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

function pointsOrNull(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= POINTS_ADJUSTMENT_MAX
    ? value
    : null;
}

/** Reads a stored payload back; the shape `normalizeProposal` wrote. */
export function readNewEventPayload(
  payload: AiSuggestionPayload,
): NewEventSuggestionPayload {
  return {
    name: text(payload.name, EVENT_NAME_MAX_LENGTH) ?? '',
    description: text(payload.description, EVENT_DESCRIPTION_MAX_LENGTH),
    location: text(payload.location, EVENT_LOCATION_MAX_LENGTH),
    start_time: instantOrNull(payload.start_time) ?? '',
    end_time: instantOrNull(payload.end_time) ?? '',
    point_value: pointsOrNull(payload.point_value),
    points_from: pointsFromOrNull(payload.points_from),
    event_type_id: idOrNull(payload.event_type_id),
    is_mandatory: payload.is_mandatory === true,
    attendance: attendanceOrNull(payload.attendance),
    attendance_line: text(payload.attendance_line, ATTENDANCE_LINE_MAX),
    invitees_line: text(payload.invitees_line, INVITEES_LINE_MAX),
    attendance_from: pointsFromOrNull(payload.attendance_from),
    recurrence_rule: ruleOrNull(payload.recurrence_rule),
    ...shapeOf(payload),
    is_tentative: payload.is_tentative === true,
    calendar_only: payload.calendar_only === true,
    end_guessed: payload.end_guessed === true,
    time_zone: zoneOrNull(payload.time_zone),
  };
}

/** What the change log compares for a proposed event (Paul, 2026-11-22). */
export const NEW_EVENT_CHANGE_FIELDS: ChangeFieldSpec = {
  name: 'text',
  description: 'text',
  location: 'text',
  start_time: 'instant',
  end_time: 'instant',
  length_minutes: 'number',
  point_value: 'number',
  event_type_id: 'id',
  is_mandatory: 'boolean',
  recurrence_rule: 'text',
  // How it happens (#6099).
  timing: 'text',
  start_date: 'text',
  end_date: 'text',
  is_tentative: 'boolean',
  calendar_only: 'boolean',
  // Who is invited: null on every side is the whole chapter. A proposal
  // carries none today (set in the form); a proposal that does is compared.
  required_role_ids: 'ids',
  optional_role_ids: 'ids',
  excluded_role_ids: 'ids',
  // People named one by one (#6304).
  required_user_ids: 'ids',
  optional_user_ids: 'ids',
  excluded_user_ids: 'ids',
  // Whether a member holding none of those roles is invited: "only these
  // roles" and "everyone, these roles required" list the same ids.
  others_invited: 'boolean',
  // Members with no base role, when an officer set them apart (#8816).
  no_base_role: 'text',
};

function lengthMinutes(start: string, end: string): number | null {
  const from = Date.parse(start);
  const to = Date.parse(end);
  return Number.isNaN(from) || Number.isNaN(to)
    ? null
    : Math.round((to - from) / 60_000);
}

/** A stored proposal as the change log's fields. */
export function newEventChangeView(payload: AiSuggestionPayload): ChangeView {
  const event = readNewEventPayload(payload);
  // A card since #5853 proposes its list as `attendance`, sent as these
  // fields on commit; read them the same way so kept reads as kept.
  if (event.attendance) {
    const wire = attendanceToWire(event.attendance);
    return {
      ...event,
      length_minutes: lengthMinutes(event.start_time, event.end_time),
      is_mandatory: wire.is_mandatory,
      required_role_ids: wire.required_role_ids,
      optional_role_ids: wire.optional_role_ids,
      excluded_role_ids: wire.excluded_role_ids,
      required_user_ids: wire.required_user_ids,
      optional_user_ids: wire.optional_user_ids,
      excluded_user_ids: wire.excluded_user_ids,
      others_invited: wire.others_invited,
      no_base_role: null,
    };
  }
  return {
    ...event,
    length_minutes: lengthMinutes(event.start_time, event.end_time),
    required_role_ids: payload.required_role_ids ?? null,
    optional_role_ids: payload.optional_role_ids ?? null,
    excluded_role_ids: payload.excluded_role_ids ?? null,
    required_user_ids: [],
    optional_user_ids: [],
    excluded_user_ids: [],
    others_invited: eventOthersInvited({
      required_role_ids: idsOrNull(payload.required_role_ids),
      others_invited:
        typeof payload.others_invited === 'boolean'
          ? payload.others_invited
          : null,
    }),
    no_base_role: null,
  };
}

function idsOrNull(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
    ? value
    : null;
}

/**
 * An event as saved, as the change log's fields. `off` is the roles every
 * event for everyone leaves out (#8816): the server did that, and so it did
 * members with no base role, so neither reads as the member narrowing it.
 */
export function savedEventChangeView(
  event: Event,
  off: readonly string[] = [],
): ChangeView {
  return {
    name: event.name,
    description: event.description,
    location: event.location,
    start_time: event.start_time,
    end_time: event.end_time,
    length_minutes: lengthMinutes(event.start_time, event.end_time),
    point_value: event.point_value,
    event_type_id: event.event_type_id,
    is_mandatory: event.is_mandatory,
    recurrence_rule: event.recurrence_rule,
    timing: event.timing,
    start_date: event.start_date,
    end_date: event.end_date,
    is_tentative: event.is_tentative,
    calendar_only: event.calendar_only,
    required_role_ids: event.required_role_ids,
    optional_role_ids: event.optional_role_ids,
    excluded_role_ids:
      event.excluded_role_ids?.filter((id) => !off.includes(id)) ?? null,
    required_user_ids: event.required_user_ids ?? [],
    optional_user_ids: event.optional_user_ids ?? [],
    excluded_user_ids: event.excluded_user_ids ?? [],
    others_invited: eventOthersInvited(event),
    no_base_role:
      event.no_base_role === 'not_invited'
        ? null
        : (event.no_base_role ?? null),
  };
}

function incomplete(message: string): InvalidInputError {
  return new InvalidInputError({ code: 'ai.suggestion.incomplete', message });
}

/**
 * An event to create, distinct from the `event` kind (#3930), whose accept
 * records an event the officer already made in its form.
 *
 * A proposed event (#718: "put formal on the calendar for December 5 at
 * 8"). Accepting it creates the event through {@link EventService.create} as
 * the officer who accepted: the members it invites get the usual new-event
 * push, and no chat card is posted.
 */
@Injectable()
export class NewEventSuggestionKind implements AiSuggestionKindHandler {
  readonly kind = 'new_event' as const;
  readonly requiredPermission = SystemPermissions.EVENTS_CREATE;
  readonly module = 'events';
  readonly expiresAfterDays = NEW_EVENT_SUGGESTION_EXPIRY_DAYS;
  readonly pushCategory = 'events';

  /**
   * Every accept is compared with the event as it was saved, read back, so
   * one confirmed as shown and one made in the form are logged alike (what
   * the form set, such as who is invited, is in the event).
   */
  readonly changeLog: AiSuggestionChangeLog = {
    fields: NEW_EVENT_CHANGE_FIELDS,
    view: newEventChangeView,
    madeInForm: (payload) => madeEventIdOf(payload) !== null,
    readSaved: async ({ chapterId, resultId }) => {
      const [event, inclusions] = await Promise.all([
        this.events.findById(resultId, chapterId),
        this.rbac.inclusions(chapterId),
      ]);
      return savedEventChangeView(event, inclusions.offRoleIds('events'));
    },
  };

  constructor(
    private readonly events: EventService,
    private readonly eventTypes: EventTypeService,
    private readonly rbac: RbacService,
  ) {}

  describeBatch(count: number): string {
    return count === 1
      ? '1 suggested event to review'
      : `${count} suggested events to review`;
  }

  normalizeProposal(raw: unknown): AiSuggestionPayload | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const input = raw as Record<string, unknown>;
    const name = text(input.name, EVENT_NAME_MAX_LENGTH);
    const start = instantOrNull(input.start_time);
    const end = instantOrNull(input.end_time);
    if (!name || !start || !end || end <= start) return null;
    const event: NewEventSuggestionPayload = {
      name,
      description: text(input.description, EVENT_DESCRIPTION_MAX_LENGTH),
      location: text(input.location, EVENT_LOCATION_MAX_LENGTH),
      start_time: start,
      end_time: end,
      point_value: pointsOrNull(input.point_value),
      points_from: pointsFromOrNull(input.points_from),
      event_type_id: idOrNull(input.event_type_id),
      is_mandatory: input.is_mandatory === true,
      attendance: attendanceOrNull(input.attendance),
      attendance_line: text(input.attendance_line, ATTENDANCE_LINE_MAX),
      invitees_line: text(input.invitees_line, INVITEES_LINE_MAX),
      attendance_from: pointsFromOrNull(input.attendance_from),
      recurrence_rule: ruleOrNull(input.recurrence_rule),
      ...shapeOf(input),
      is_tentative: input.is_tentative === true,
      calendar_only: input.calendar_only === true,
      end_guessed: false,
      time_zone: zoneOrNull(input.time_zone),
    };
    event.end_guessed = event.timing === 'timed' && input.end_guessed === true;
    // A dated event repeats only once it has a time (`EventService.create`).
    if (event.timing !== 'timed') event.recurrence_rule = null;
    // Never from a proposal: only the member's accept names an event made.
    return { ...event };
  }

  applyEdits(
    payload: AiSuggestionPayload,
    edits: Record<string, unknown>,
  ): AiSuggestionPayload {
    // Made in the event form from the card's Edit: whatever the member set
    // there is the event, so the accept records it and the proposal's own
    // fields are left as they were.
    if (edits.event_id !== undefined) {
      if (typeof edits.event_id !== 'string' || !UUID.test(edits.event_id)) {
        throw incomplete('Add the event from its form first.');
      }
      return { ...payload, event_id: edits.event_id };
    }
    const next = readNewEventPayload(payload);
    const has = (key: string) => edits[key] !== undefined;
    if (has('name')) {
      const name = text(edits.name, EVENT_NAME_MAX_LENGTH);
      if (!name) throw new InvalidInputError('An event needs a name.');
      next.name = name;
    }
    if (has('location')) {
      next.location = text(edits.location, EVENT_LOCATION_MAX_LENGTH);
    }
    if (has('start_time')) {
      const start = instantOrNull(edits.start_time);
      if (!start) throw new InvalidInputError('Pick when it starts.');
      next.start_time = start;
    }
    if (has('end_time')) {
      const end = instantOrNull(edits.end_time);
      if (!end) throw new InvalidInputError('Pick when it ends.');
      next.end_time = end;
      // Picked on the card: no longer a guess.
      next.end_guessed = false;
    }
    if (has('point_value')) {
      const points = pointsOrNull(edits.point_value);
      if (points === null) {
        throw new InvalidInputError(
          `Points are a whole number from 0 to ${POINTS_ADJUSTMENT_MAX}.`,
        );
      }
      // Typed on the card: no longer copied from anywhere.
      if (points !== next.point_value) next.points_from = null;
      next.point_value = points;
    }
    if (next.end_time <= next.start_time) {
      throw new InvalidInputError('An event ends after it starts.');
    }
    return { ...next };
  }

  /**
   * An event made in the form counts as changed: the member opened Edit
   * because the card was not what they wanted, and what they changed there
   * is the form's to know. Otherwise, any difference in the payload.
   */
  countsAsEdited(
    proposed: AiSuggestionPayload,
    accepted: AiSuggestionPayload,
  ): boolean {
    if (madeEventIdOf(accepted)) return true;
    return (
      JSON.stringify(readNewEventPayload(proposed)) !==
      JSON.stringify(readNewEventPayload(accepted))
    );
  }

  assertAcceptable(payload: AiSuggestionPayload): void {
    if (madeEventIdOf(payload)) return;
    const event = readNewEventPayload(payload);
    if (!event.name) throw incomplete('An event needs a name.');
    if (!event.start_time || !event.end_time) {
      throw incomplete('Pick when it starts and ends.');
    }
    // Never a default nobody chose (Paul, 2026-11-16).
    if (event.point_value === null) {
      throw incomplete('Say how many points it is worth, 0 for none.');
    }
  }

  /** The id, unless the chapter's types were read and it isn't among them. */
  private async typeStillThere(
    id: string | null,
    chapterId: string,
  ): Promise<string | null> {
    if (id === null) return null;
    const types = await this.eventTypes.list(chapterId).catch(() => null);
    if (types === null) return id;
    return types.some((type) => type.id === id) ? id : null;
  }

  async commit(input: {
    chapterId: string;
    userId: string;
    payload: AiSuggestionPayload;
  }): Promise<AiSuggestionCommitResult> {
    const madeId = madeEventIdOf(input.payload);
    if (madeId) {
      // Missing, another chapter's, or not this member's own: all answer
      // 404, as the event route does for an event the member can't see, so
      // naming someone else's event confirms nothing (as the `event` kind).
      const made = await this.events.findById(madeId, input.chapterId);
      if (made.created_by !== input.userId) {
        throw new NotFoundError('Event not found');
      }
      return { resultId: made.id };
    }
    const event = readNewEventPayload(input.payload);
    // The type Ask matched may have been deleted since: the event is made
    // without it rather than refused until the card expires (#5148).
    const typeId = await this.typeStillThere(
      event.event_type_id,
      input.chapterId,
    );
    // Who it invites, as the event form would send it. A card from before
    // #5853 has no list: everyone, as `is_mandatory` says.
    const wire = event.attendance ? attendanceToWire(event.attendance) : null;
    const created = await this.events.create(
      {
        chapter_id: input.chapterId,
        created_by: input.userId,
        name: event.name,
        description: event.description,
        location: event.location,
        // A dated one is sent as its days, and the event route works out its
        // instants in the zone it was proposed in (#6099).
        ...(event.timing === 'timed'
          ? { start_time: event.start_time, end_time: event.end_time }
          : {
              timing: event.timing,
              start_date: event.start_date,
              end_date: event.end_date,
            }),
        ...(event.is_tentative ? { is_tentative: true } : {}),
        ...(event.calendar_only ? { calendar_only: true } : {}),
        is_mandatory: wire ? wire.is_mandatory : event.is_mandatory,
        ...(wire
          ? {
              required_role_ids: wire.required_role_ids,
              optional_role_ids: wire.optional_role_ids,
              excluded_role_ids: wire.excluded_role_ids,
              required_user_ids: wire.required_user_ids,
              optional_user_ids: wire.optional_user_ids,
              excluded_user_ids: wire.excluded_user_ids,
              // Always said: the server and its event service ship together.
              others_invited: wire.others_invited,
            }
          : {}),
        ...(event.point_value === null
          ? {}
          : { point_value: event.point_value }),
        ...(typeId === null ? {} : { event_type_id: typeId }),
        ...(event.recurrence_rule === null
          ? {}
          : { recurrence_rule: event.recurrence_rule }),
        // Never a chat card (no `channel_id`).
      },
      event.time_zone,
    );
    return { resultId: created.id };
  }
}

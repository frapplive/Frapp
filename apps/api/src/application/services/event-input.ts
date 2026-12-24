import { Event } from '#domain/entities/event.entity';
import type { GeofenceCoordinate } from '#domain/entities/geofence.entity';
import {
  agendaOutlineOf,
  agendaProblem,
  agendaSectionOf,
  normalizeAgendaOutline,
  normalizeAgendaText,
  readAgendaFromMessage,
  readAgendaTabledFrom,
  withAgendaOutline,
  attendanceTierIdOf,
  eventOthersInvited,
  splitAttendancePicks,
  type EventAgendaItem,
  type EventAttendancePicks,
  type EventAttendanceStatus,
  type EventTiming,
  type MentionPick,
} from '@repo/validation';
import type { FrappLinkInput } from './frapp-link/frapp-link-input';
import { InvalidInputError } from '#domain/errors/domain-error';
import type { RoleInclusions } from '#domain/utils/role-inclusions';

export interface CreateEventInput {
  chapter_id: string;
  name: string;
  description?: string | null;
  location?: string | null;
  /** Required for a timed event; a dated event's bounds are the server's. */
  start_time?: string;
  end_time?: string;
  /** Omitted: timed (#6098). The rules are `event-timing-input.ts`. */
  timing?: EventTiming;
  /** First and last day of a dated event, `YYYY-MM-DD`. */
  start_date?: string | null;
  end_date?: string | null;
  is_tentative?: boolean;
  /** On the calendar only: no check-in, points or absences (#6098). */
  calendar_only?: boolean;
  point_value?: number;
  is_mandatory?: boolean;
  recurrence_rule?: string | null;
  required_role_ids?: string[] | null;
  optional_role_ids?: string[] | null;
  excluded_role_ids?: string[] | null;
  /** People one by one (#6304): `users.id`s, each beating every role. */
  required_user_ids?: string[];
  optional_user_ids?: string[];
  excluded_user_ids?: string[];
  others_invited?: boolean;
  /** What it asks of members with no base role (#8816). */
  no_base_role?: EventAttendanceStatus;
  notes?: string | null;
  /** This meeting's agenda, whole (#4934); omitted leaves it. */
  agenda?: EventAgendaItem[];
  /** This meeting's attachments, whole (#4934); omitted leaves it. */
  attachments?: EventAttachmentInput[];
  /**
   * Whether `attachments` was sent by a build that knows every Frapp link
   * kind. Phone builds from before Frapp links don't send it and drop the
   * kinds they can't read, so for them the stored minutes, event and message
   * links are kept (`spec/behavior/frapp-links.md`). Never stored.
   */
  attachments_all_kinds?: boolean;
  check_in_zone?: GeofenceCoordinate[] | null;
  check_in_zone_name?: string | null;
  check_in_opens_minutes?: number;
  /** One of the chapter's event types, or omitted for none (#3730). */
  event_type_id?: string | null;
  /**
   * The chat channel whose header shows the event (#7689), or omitted for
   * the same people rule (`event-channel.ts`).
   */
  shows_in_channel_id?: string | null;
  /** Creator user id — used as the chat card sender when posting via `/event`. */
  created_by?: string;
  /**
   * When set together with `client_message_id`, an interactive event card is
   * posted to this chat channel after the row commits (the `/event` slash
   * command). Omitted for dashboard creates.
   */
  channel_id?: string;
  client_message_id?: string;
  /**
   * The note sent with the card (#8187), and the members its `@` picker
   * wrote into it. Only with `channel_id`.
   */
  content?: string;
  mention_picks?: readonly MentionPick[];
  /**
   * Skip the new-event push. Only an internal caller sets it: starting minutes
   * for a meeting that had no event makes one after the fact
   * (`MeetingService.start`), and "New event" for a meeting that already
   * happened would be noise. The DTO has no such field.
   */
  silent?: boolean;
}

/**
 * The created event row, plus whether the chat card that accompanies it was
 * posted.
 *
 * `card_posted` is present ONLY when this request actually attempted a card —
 * chat context supplied (`channel_id` + `client_message_id`) and a creator
 * to post as. A dashboard create's response shape is therefore unchanged. The
 * card stays best-effort — a failed post never rolls the event back — but the
 * caller now learns it failed instead of inferring success from the 2xx and
 * leaving its optimistic placeholder up forever (#1717). Recurring children
 * are side effects of this write and are not in this return value; the parent
 * is what `POST /v1/events` publishes.
 */
export type CreateEventResult = Event & {
  card_posted?: boolean;
};

export interface UpdateEventInput {
  name?: string;
  description?: string | null;
  location?: string | null;
  start_time?: string;
  end_time?: string;
  /** Changes the event's shape; see `resolveUpdateTiming` (#6098). */
  timing?: EventTiming;
  start_date?: string | null;
  end_date?: string | null;
  is_tentative?: boolean;
  calendar_only?: boolean;
  point_value?: number;
  is_mandatory?: boolean;
  recurrence_rule?: string | null;
  required_role_ids?: string[] | null;
  optional_role_ids?: string[] | null;
  excluded_role_ids?: string[] | null;
  /** People one by one (#6304): `users.id`s, each beating every role. */
  required_user_ids?: string[];
  optional_user_ids?: string[];
  excluded_user_ids?: string[];
  others_invited?: boolean;
  /** What it asks of members with no base role (#8816). */
  no_base_role?: EventAttendanceStatus | null;
  /**
   * Never from a request: {@link audienceUpdate} writes them beside
   * `no_base_role`, so a series edit carries them to every meeting too.
   */
  base_role_ids?: string[] | null;
  unheld_role_ids?: string[];
  /**
   * Never from a request: {@link attendanceUpdate} derives it from the role
   * lists, so a series edit carries it to every meeting it rewrites.
   */
  attendance_picks?: EventAttendancePicks | null;
  notes?: string | null;
  /** This meeting's agenda, whole (#4934); omitted leaves it. */
  agenda?: EventAgendaItem[];
  /** This meeting's attachments, whole (#4934); omitted leaves it. */
  attachments?: EventAttachmentInput[];
  /**
   * Whether `attachments` was sent by a build that knows every Frapp link
   * kind. Phone builds from before Frapp links don't send it and drop the
   * kinds they can't read, so for them the stored minutes, event and message
   * links are kept (`spec/behavior/frapp-links.md`). Never stored.
   */
  attachments_all_kinds?: boolean;
  /**
   * Whether `agenda` was sent by a build that sends each item's outline
   * (`indented`, `tabled`, `section`, #6478). Phone builds from before it
   * drop those fields, so for them each item keeps the stored outline of the
   * item with its id. Never stored.
   */
  agenda_outline?: boolean;
  /**
   * The `agenda_revision` the sent `agenda` was edited from (#6483). When it
   * no longer matches the stored one the save is refused 409
   * `event.agenda_stale` and nothing is written. Without it (phone builds
   * from before it) the agenda is written as sent. Never stored.
   */
  agenda_revision?: number;
  check_in_zone?: GeofenceCoordinate[] | null;
  check_in_zone_name?: string | null;
  check_in_opens_minutes?: number;
  /** `null` clears the type; omitted leaves it. */
  event_type_id?: string | null;
  /** `null` goes back to the same people rule; omitted leaves it (#7689). */
  shows_in_channel_id?: string | null;
}

/**
 * What a series edit may write (`EventSeriesService.updateSeries`): an
 * update without a meeting's own `agenda` and `attachments` (#4934), which
 * `EventService.update` writes to the addressed occurrence only. Leaving them
 * out of the type means no series path can copy them across by accident.
 */
export type SeriesUpdateInput = Omit<
  UpdateEventInput,
  | 'agenda'
  | 'attachments'
  | 'attachments_all_kinds'
  | 'agenda_outline'
  | 'agenda_revision'
>;

type AttendanceLists = Pick<
  Event,
  'required_role_ids' | 'optional_role_ids' | 'excluded_role_ids'
>;

type AttendanceColumns = Partial<AttendanceLists> & {
  attendance_picks?: EventAttendancePicks | null;
  others_invited?: boolean | null;
};

/** Who an event is for, as {@link audienceOfEveryone} reads it. */
type AudienceInput = Partial<AttendanceLists> & {
  others_invited?: boolean | null;
  no_base_role?: EventAttendanceStatus | null;
};

/** The columns that say whom "everyone" leaves out of an event (#8816). */
type AudienceColumns = {
  excluded_role_ids: string[] | null;
  no_base_role: EventAttendanceStatus | null;
  base_role_ids: string[] | null;
  unheld_role_ids: string[];
};

/**
 * Whom an event for everyone leaves out, written on the event (#8816,
 * `spec/behavior/events.md` § Who everyone leaves out): every role whose
 * Events switch is off joins `excluded_role_ids`, and members with no base
 * role are not invited. A role the request names in any list keeps the answer
 * it gave, and `no_base_role` sent wins, so an officer's Invite holds.
 *
 * This is the one place the switches reach an event, whichever screen, chat
 * command, suggestion or older app made it: every later check reads the
 * event, and flipping a switch changes only events made after.
 */
export function audienceOfEveryone(
  input: AudienceInput,
  inclusions: RoleInclusions,
): AudienceColumns {
  const lists = [
    input.required_role_ids,
    input.optional_role_ids,
    input.excluded_role_ids,
  ];
  const everyone = eventOthersInvited({
    others_invited: input.others_invited,
    required_role_ids: input.required_role_ids,
  });
  const named = new Set(
    lists.flatMap((list) => (list ?? []).map((id) => id.toLowerCase())),
  );
  const leftOut = everyone
    ? inclusions
        .offRoleIds('events')
        .filter((id) => !named.has(id.toLowerCase()))
    : [];
  const baseRoleIds = inclusions.baseRoleIds;
  const noBaseRole =
    baseRoleIds.length === 0
      ? null
      : (input.no_base_role ?? (everyone ? 'not_invited' : null));
  return {
    excluded_role_ids:
      leftOut.length > 0
        ? [...(input.excluded_role_ids ?? []), ...leftOut]
        : (input.excluded_role_ids ?? null),
    no_base_role: noBaseRole,
    base_role_ids: noBaseRole === null ? null : baseRoleIds,
    unheld_role_ids: [],
  };
}

/**
 * What an edit changes about whom everyone leaves out, or `{}`. An event that
 * wasn't for everyone and now is counts as new, so it leaves out whom the
 * switches do today; one that already was keeps who it was for, and only an
 * answer for members with no base role is written.
 */
export function audienceUpdate(
  input: AudienceInput,
  existing: Pick<
    Event,
    | keyof AttendanceLists
    | 'attendance_picks'
    | 'others_invited'
    | 'no_base_role'
  >,
  inclusions: RoleInclusions,
): Partial<AudienceColumns> {
  const picks = existing.attendance_picks;
  const after: AudienceInput = {
    required_role_ids:
      input.required_role_ids !== undefined
        ? input.required_role_ids
        : (picks?.required ?? existing.required_role_ids),
    optional_role_ids:
      input.optional_role_ids !== undefined
        ? input.optional_role_ids
        : (picks?.optional ?? existing.optional_role_ids),
    excluded_role_ids:
      input.excluded_role_ids !== undefined
        ? input.excluded_role_ids
        : (picks?.not_invited ?? existing.excluded_role_ids),
    others_invited: input.others_invited ?? existing.others_invited,
    no_base_role: input.no_base_role ?? existing.no_base_role,
  };
  if (!eventOthersInvited(existing) && eventOthersInvited(after)) {
    return audienceOfEveryone(after, inclusions);
  }
  if (input.no_base_role === undefined || input.no_base_role === null) {
    return {};
  }
  const baseRoleIds = inclusions.baseRoleIds;
  return baseRoleIds.length === 0
    ? { no_base_role: null, base_role_ids: null }
    : { no_base_role: input.no_base_role, base_role_ids: baseRoleIds };
}

/**
 * A create's attendance columns (`spec/behavior/events.md` § Attendance by
 * role): a list may name a tier as `tier:<id>` beside role ids. Such an
 * event keeps the lists as sent in `attendance_picks` and its role lists hold
 * only role ids, which the database tops up with every tier's roles
 * (`events_expand_attendance_picks`). An event naming no tier is written
 * exactly as before, with `attendance_picks` null.
 *
 * An event that names a tier always stores `others_invited`: left null, it
 * would read through `required_role_ids` (`eventOthersInvited`), and a tier
 * with no roles expands to none, which would open "Cabinet required, nobody
 * else invited" to the whole chapter.
 */
export function attendanceCreate(
  input: Pick<
    CreateEventInput,
    | 'required_role_ids'
    | 'optional_role_ids'
    | 'excluded_role_ids'
    | 'others_invited'
  >,
): AttendanceLists & {
  attendance_picks: EventAttendancePicks | null;
  others_invited: boolean | null;
} {
  const split = splitAttendancePicks({
    required_role_ids: input.required_role_ids ?? null,
    optional_role_ids: input.optional_role_ids ?? null,
    excluded_role_ids: input.excluded_role_ids ?? null,
  });
  const others_invited =
    input.others_invited ??
    (split.attendance_picks
      ? eventOthersInvited({ required_role_ids: input.required_role_ids })
      : null);
  return { ...split, others_invited };
}

/**
 * An update's attendance columns, or `{}` when it sends no list.
 *
 * - Naming no tier, on an event that names none, it writes just the lists
 *   sent, as before tiers.
 * - Otherwise a list the update leaves out keeps what the event picked (its
 *   picks when it names a tier, else its role list), so a request that sends
 *   one list neither drops a tier nor flattens the others.
 * - Sent by a build that predates tiers (no `tier:` entry anywhere), the
 *   lists are written as role lists and the picks cleared: the event keeps
 *   the roles it was showing that build.
 * - Naming a tier, `others_invited` is written out (as on create) when the
 *   update doesn't send it and the row holds none.
 */
export function attendanceUpdate(
  input: Pick<
    UpdateEventInput,
    | 'required_role_ids'
    | 'optional_role_ids'
    | 'excluded_role_ids'
    | 'others_invited'
  >,
  existing: Pick<
    Event,
    keyof AttendanceLists | 'attendance_picks' | 'others_invited'
  >,
): AttendanceColumns {
  const sent =
    input.required_role_ids !== undefined ||
    input.optional_role_ids !== undefined ||
    input.excluded_role_ids !== undefined;
  if (!sent) return {};
  const picks = existing.attendance_picks;
  const namesTier = [
    ...(input.required_role_ids ?? []),
    ...(input.optional_role_ids ?? []),
    ...(input.excluded_role_ids ?? []),
  ].some((entry) => attendanceTierIdOf(entry) !== null);
  if (!picks && !namesTier) {
    const only: AttendanceColumns = {};
    if (input.required_role_ids !== undefined) {
      only.required_role_ids = input.required_role_ids;
    }
    if (input.optional_role_ids !== undefined) {
      only.optional_role_ids = input.optional_role_ids;
    }
    if (input.excluded_role_ids !== undefined) {
      only.excluded_role_ids = input.excluded_role_ids;
    }
    return only;
  }
  const kept = (
    given: string[] | null | undefined,
    picked: string[] | undefined,
    stored: string[] | null,
  ) => (given !== undefined ? given : (picked ?? stored));
  const lists = {
    required_role_ids: kept(
      input.required_role_ids,
      picks?.required,
      existing.required_role_ids,
    ),
    optional_role_ids: kept(
      input.optional_role_ids,
      picks?.optional,
      existing.optional_role_ids,
    ),
    excluded_role_ids: kept(
      input.excluded_role_ids,
      picks?.not_invited,
      existing.excluded_role_ids,
    ),
  };
  const split: AttendanceColumns = splitAttendancePicks(lists);
  if (
    split.attendance_picks &&
    input.others_invited === undefined &&
    existing.others_invited === null
  ) {
    split.others_invited = eventOthersInvited({
      required_role_ids: lists.required_role_ids,
    });
  }
  return split;
}

/**
 * Which occurrences of a recurring event a write applies to.
 *
 * `spec/behavior/events.md` § Recurring events fixes this at two values, not
 * the usual calendar-app three: *"Each instance can be individually edited or
 * canceled. Recurrence rules can be modified (changes apply to future instances
 * only)."* There is deliberately no "this and past" — see `EventSeriesService.partitionByTime` for
 * why the past boundary is enforced rather than merely documented.
 *
 * `'instance'` is the default on every route so existing callers, which send no
 * scope at all, keep their exact current single-row behavior.
 */
export type EventMutationScope = 'instance' | 'series';

/**
 * An attachment as a request sends it (#4934): a Frapp link's flat shape
 * (`FrappLinkInput`), normalized by `normalizeFrappLinks(…, 'event')`.
 */
export type EventAttachmentInput = FrappLinkInput;

/**
 * Normalize an inbound check-in zone to what the column stores.
 *
 * An empty array **clears** the zone, mirroring the `required_role_ids` wire
 * semantics already documented in `spec/behavior/events.md` — one rule for
 * "unset this optional collection" across the whole event payload rather than
 * two. A 1- or 2-point array is rejected here so the caller gets a 400 naming
 * the problem instead of a 500 surfacing from the table's shape CHECK.
 */
export function normalizeCheckInZone(
  zone: GeofenceCoordinate[] | null | undefined,
): GeofenceCoordinate[] | null | undefined {
  if (zone === undefined) return undefined;
  if (zone === null || zone.length === 0) return null;
  if (zone.length < 3) {
    throw new InvalidInputError(
      'check_in_zone must have at least 3 points, or be empty to clear it',
    );
  }
  return zone;
}

/**
 * An agenda as the column stores it (#4934): each item's text trimmed with
 * inner whitespace collapsed, and its outline (#6478) as sent, in the order
 * `normalizeAgendaOutline` keeps (New business last, no first item of a part
 * indented). An empty item, a duplicate id, or a list past the limits is a
 * 400 naming it, rather than the table check's 500. The DTO has already
 * checked each field's type and length. `tabled_from` is never taken from
 * here ({@link keepAgendaServerFields}).
 */
export function normalizeAgenda(
  items: readonly EventAgendaItem[] | undefined,
): EventAgendaItem[] | undefined {
  if (items === undefined) return undefined;
  const cleaned = items.map((item) =>
    withAgendaOutline(
      { id: item.id, text: normalizeAgendaText(item.text), done: item.done },
      agendaOutlineOf(item),
    ),
  );
  const problem = agendaProblem(cleaned);
  if (problem) throw new InvalidInputError(problem);
  assertUniqueIds(cleaned, 'agenda');
  return normalizeAgendaOutline(cleaned);
}

/**
 * `next` with what the server keeps by item id from the stored item of the
 * same id: always `tabled_from` (#5534), `added_by` (#7283) and
 * `from_message` (#7689), which a client never sets or changes; and, when the save comes from a build that doesn't send the
 * outline (`outlineSent` false, #6478), each item's `indented`, `tabled`
 * and `section`, so a phone build from before it never drops them. A new
 * item from such a build is a top-level item of the agenda's own part.
 *
 * Once the meeting has started (`started`), such a build can only check
 * items off, so a New business item missing from its save was added by
 * someone else after its copy was read: it is kept rather than taken off.
 *
 * An item whose id isn't stored yet is new, and is stamped `added_by` with
 * `actorId`, the member saving it (#7283), when the save names one.
 */
export function keepAgendaServerFields(
  next: readonly EventAgendaItem[],
  stored: readonly EventAgendaItem[] | null | undefined,
  outlineSent: boolean,
  started = false,
  actorId?: string,
): EventAgendaItem[] {
  const byId = new Map((stored ?? []).map((item) => [item.id, item]));
  const sentIds = new Set(next.map((item) => item.id));
  const unseen =
    !outlineSent && started
      ? (stored ?? []).filter(
          (item) =>
            agendaSectionOf(item) === 'new_business' && !sentIds.has(item.id),
        )
      : [];
  return normalizeAgendaOutline([
    ...next.map((item) => {
      const before = byId.get(item.id);
      const base = withAgendaOutline(
        { id: item.id, text: item.text, done: item.done },
        outlineSent
          ? agendaOutlineOf(item)
          : before
            ? agendaOutlineOf(before)
            : { indented: false, tabled: false, section: 'agenda' },
      );
      const from = before ? readAgendaTabledFrom(before.tabled_from) : null;
      const addedBy = before ? addedByOf(before) : (actorId ?? null);
      const fromMessage = before
        ? readAgendaFromMessage(before.from_message)
        : null;
      return {
        ...base,
        ...(from ? { tabled_from: from } : {}),
        ...(addedBy ? { added_by: addedBy } : {}),
        ...(fromMessage ? { from_message: fromMessage } : {}),
      };
    }),
    ...unseen,
  ]);
}

/** A stored item's `added_by`, when it holds one (#7283). */
function addedByOf(item: EventAgendaItem): string | null {
  return typeof item.added_by === 'string' && item.added_by
    ? item.added_by
    : null;
}

/**
 * A new event's agenda (#7283): every item was added by whoever creates the
 * event, when the create names them.
 */
export function stampAgendaAddedBy(
  items: readonly EventAgendaItem[],
  actorId: string | null | undefined,
): EventAgendaItem[] {
  return actorId
    ? items.map((item) => ({ ...item, added_by: actorId }))
    : [...items];
}

function assertUniqueIds(
  items: readonly { id: string }[],
  field: 'agenda',
): void {
  const seen = new Set<string>();
  for (const { id } of items) {
    if (!id.trim()) {
      throw new InvalidInputError(`Every ${field} entry needs an id.`);
    }
    if (seen.has(id)) {
      throw new InvalidInputError(`${field} has two entries with id ${id}.`);
    }
    seen.add(id);
  }
}

/**
 * Why an event can't be on the calendar only, or null when it can
 * (`spec/behavior/events.md` § Dates, tentative and on the calendar only,
 * #6098). Nobody attends a calendar-only event, so no role or person can be
 * Required at it; Not invited still hides it from one, and Optional shows it
 * to one that everyone leaves out (#8816).
 */
export function calendarOnlyRolesProblem(lists: {
  required_role_ids?: readonly string[] | null;
  no_base_role?: EventAttendanceStatus | null;
  required_user_ids?: readonly string[] | null;
}): string | null {
  if (
    (lists.required_role_ids?.length ?? 0) > 0 ||
    lists.no_base_role === 'required'
  ) {
    return 'An event on the calendar only requires no role; send required_role_ids empty, or turn calendar_only off.';
  }
  return (lists.required_user_ids?.length ?? 0) > 0
    ? 'An event on the calendar only has no Required people; send required_user_ids empty, or turn calendar_only off.'
    : null;
}

/** The three people lists (#6304), as a request may send them. */
export type PeopleLists = Pick<
  CreateEventInput,
  'required_user_ids' | 'optional_user_ids' | 'excluded_user_ids'
>;

const PEOPLE_KEYS = [
  'required_user_ids',
  'optional_user_ids',
  'excluded_user_ids',
] as const;

/**
 * The people lists a request sent, each without repeats, or `{}` when it sent
 * none. A `null` list (the DTO's `@IsOptional` lets one through, as it does
 * for the role lists) reads as `[]`, a clear. One person in two lists is a
 * 400: each person has one answer.
 */
export function normalizePeople(input: PeopleLists): PeopleLists {
  const out: PeopleLists = {};
  const seen = new Set<string>();
  for (const key of PEOPLE_KEYS) {
    const list = input[key] as readonly string[] | null | undefined;
    if (list === undefined) continue;
    const ids = [...new Set((list ?? []).map((id) => id.toLowerCase()))];
    for (const id of ids) {
      if (seen.has(id)) {
        throw new InvalidInputError(
          'A member can be in only one of required_user_ids, optional_user_ids and excluded_user_ids.',
        );
      }
      seen.add(id);
    }
    out[key] = ids;
  }
  return out;
}

/**
 * An update's people lists against what the event stores (#6304). Sending
 * any list writes all three: a list the request left out keeps what is
 * stored, less anyone the request put in another list, so a PATCH that sends
 * only `excluded_user_ids: [X]` moves X out of Required rather than leaving
 * them in both. `{}` when the request sent none.
 */
export function peopleUpdate(
  sent: PeopleLists,
  stored: PeopleLists,
): PeopleLists {
  if (PEOPLE_KEYS.every((key) => sent[key] === undefined)) return {};
  const moved = new Set(peopleNamed(sent));
  const out: PeopleLists = {};
  for (const key of PEOPLE_KEYS) {
    out[key] =
      sent[key] ??
      (stored[key] ?? []).filter((id) => !moved.has(id.toLowerCase()));
  }
  return out;
}

/** Every id the people lists name. */
export function peopleNamed(lists: PeopleLists): string[] {
  return [
    ...(lists.required_user_ids ?? []),
    ...(lists.optional_user_ids ?? []),
    ...(lists.excluded_user_ids ?? []),
  ];
}

/**
 * A calendar-only create as stored: no points and nobody required, whatever
 * the form still held, and no role made Required (a 400, since that is a
 * choice the member made, not a leftover default).
 */
export function calendarOnlyShape(input: CreateEventInput): CreateEventInput {
  if (!input.calendar_only) return input;
  const problem = calendarOnlyRolesProblem(input);
  if (problem) throw new InvalidInputError(problem);
  return {
    ...input,
    point_value: 0,
    is_mandatory: false,
    required_role_ids: null,
    required_user_ids: [],
  };
}

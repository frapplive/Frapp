import {
  eventCarriesOfficerSettings,
  eventOthersInvited,
} from '@repo/validation';
import { NotAllowedError } from '#domain/errors/domain-error';
import type { Event } from '#domain/entities/event.entity';
import type { UpdateEventInput } from './event-input';

/**
 * Who may change an event (Paul, 2026-12-16: "Yes, creators can edit
 * theirs"): an `events:update` holder edits any event and an
 * `events:delete` holder deletes any, and whoever made the event edits and
 * deletes it while they can still act for it (`actingCreatorOf`: still a
 * member who can see it). Charlie made an event on the wrong day and could
 * only Duplicate it, since the role held `events:create` alone.
 *
 * What the creator may not do is what a member's create may not set
 * (#3709): make anyone required or give the event points. Those stay with
 * `events:update` holders, so an edit stays within what its maker could
 * have created. Once an officer has set either on their event
 * (`eventCarriesOfficerSettings`), the creator also leaves alone who is
 * invited, On the calendar only, a repeating event's times (a series time
 * change rebuilds its upcoming meetings) and deleting it, since each of
 * those changes who an officer's rule reaches. Once a mark at their event has
 * given study hours (#8758), a creator who doesn't manage those leaves alone
 * when it starts, its type and deleting it, since each would move or erase
 * hours others earned. `EventService.assertMayUpdate`
 * and `assertMayDelete` apply the rule; the routes carry only
 * `members:view`, because a route permission can't say "or made this event".
 */

export type EventEditRefusal =
  | 'notYours'
  | 'deleteNotYours'
  | 'requirements'
  | 'officerSet'
  | 'deleteOfficerSet'
  | 'showsIn'
  | 'gaveHours'
  | 'deleteGaveHours';

/** Who is refused what, each a 403 with its own code. */
export function eventEditRefusal(kind: EventEditRefusal): NotAllowedError {
  switch (kind) {
    case 'notYours':
      return new NotAllowedError({
        code: 'event.edit_not_yours',
        message:
          'Only whoever made this event, or an officer who can edit events, changes it.',
      });
    case 'deleteNotYours':
      return new NotAllowedError({
        code: 'event.delete_not_yours',
        message:
          'Only whoever made this event, or an officer who can delete events, deletes it.',
      });
    case 'requirements':
      return new NotAllowedError({
        code: 'event.requirements_officers_only',
        message:
          'Only officers who manage events can make an event required or change its points.',
      });
    case 'officerSet':
      return new NotAllowedError({
        code: 'event.officer_settings_locked',
        message:
          "An officer gave this event points or made people required, so only officers who manage events change who's invited, On the calendar only, or when a repeating event happens.",
      });
    case 'deleteOfficerSet':
      return new NotAllowedError({
        code: 'event.delete_officers_only',
        message:
          'An officer gave this event points or made people required, so only officers who can delete events delete it.',
      });
    case 'showsIn':
      return new NotAllowedError({
        code: 'event.shows_in_officers_only',
        message:
          'Only someone who can edit events picks the channel an event shows in.',
      });
    case 'gaveHours':
      return new NotAllowedError({
        code: 'event.study_hours_locked',
        message:
          'People have study hours from this event, so an officer who can edit events, or whoever manages study hours, changes its time or type.',
      });
    case 'deleteGaveHours':
      return new NotAllowedError({
        code: 'event.delete_study_hours_locked',
        message:
          'People have study hours from this event, so an officer who can delete events, or whoever manages study hours, deletes it.',
      });
  }
}

/** The stored columns a creator's edit is checked against. */
export type CreatorEditStored = Pick<
  Event,
  | 'point_value'
  | 'is_mandatory'
  | 'calendar_only'
  | 'required_role_ids'
  | 'optional_role_ids'
  | 'excluded_role_ids'
  | 'required_user_ids'
  | 'optional_user_ids'
  | 'excluded_user_ids'
  | 'others_invited'
  | 'no_base_role'
  | 'base_role_ids'
  | 'attendance_picks'
  | 'shows_in_channel_id'
>;

/** The fields whose change moves a repeating event's meetings. */
const SERIES_TIME_FIELDS = [
  'start_time',
  'end_time',
  'timing',
  'start_date',
  'end_date',
  'recurrence_rule',
] as const satisfies readonly (keyof UpdateEventInput)[];

/** Whether the patch moves when a series' meetings happen. */
export function editMovesSeries(patch: UpdateEventInput): boolean {
  return SERIES_TIME_FIELDS.some((key) => patch[key] !== undefined);
}

/**
 * Whether the patch moves study hours already given at `row`, or takes the
 * event out of what whoever manages them looks after: another start, another
 * type, or On the calendar only. A series edit's times are one meeting's, so
 * for a series sending any at all counts, as {@link editMovesSeries} does.
 */
export function editMovesStudyHours(
  patch: UpdateEventInput,
  row: Pick<
    Event,
    'start_time' | 'timing' | 'start_date' | 'event_type_id' | 'calendar_only'
  >,
  scope: 'instance' | 'series',
): boolean {
  return (
    (scope === 'series' && editMovesSeries(patch)) ||
    (patch.start_time !== undefined &&
      Date.parse(patch.start_time) !== Date.parse(row.start_time)) ||
    (patch.timing !== undefined && patch.timing !== row.timing) ||
    (patch.start_date !== undefined && patch.start_date !== row.start_date) ||
    (patch.event_type_id !== undefined &&
      patch.event_type_id !== row.event_type_id) ||
    (patch.calendar_only === true && !row.calendar_only)
  );
}

function sameIds(
  a: readonly string[] | null | undefined,
  b: readonly string[] | null | undefined,
): boolean {
  const left = new Set(a ?? []);
  const right = new Set(b ?? []);
  return left.size === right.size && [...left].every((id) => right.has(id));
}

/**
 * What a creator without `events:update` may not change about one stored
 * row, or null when the patch is theirs to make. Each field is compared
 * with what is stored, so a form that resends the attendance rule unchanged
 * (it sends the role lists together when any list changes) still saves.
 * A role list compares with the picks the stored rule was saved from when
 * there are any, since a tier in them is stored expanded into roles.
 *
 * - `requirements`: the points, the everyone-required switch, the roles or
 *   people required, or turning on On the calendar only, which clears the
 *   points and the switch (#6098).
 * - `officerSet`: on an event an officer gave points or made people
 *   required, anything else about who it reaches (who else is invited, the
 *   optional and not-invited roles and people, On the calendar only). A
 *   person moved from Required to Optional, say, would no longer be marked.
 * - `showsIn`: the channel it shows in, which only an `events:update`
 *   holder picks (#7689). Picking one is refused by `assertShowsIn`; this
 *   catches clearing one, which that check lets through.
 */
export function creatorEditRefusal(
  patch: UpdateEventInput,
  existing: CreatorEditStored,
): 'requirements' | 'officerSet' | 'showsIn' | null {
  const picks = existing.attendance_picks;
  if (
    (patch.point_value !== undefined &&
      patch.point_value !== existing.point_value) ||
    (patch.is_mandatory !== undefined &&
      patch.is_mandatory !== existing.is_mandatory) ||
    (patch.required_user_ids !== undefined &&
      !sameIds(patch.required_user_ids, existing.required_user_ids)) ||
    (patch.required_role_ids !== undefined &&
      !sameIds(
        patch.required_role_ids,
        picks?.required ?? existing.required_role_ids,
      )) ||
    (patch.no_base_role !== undefined &&
      patch.no_base_role !== existing.no_base_role &&
      (patch.no_base_role === 'required' ||
        existing.no_base_role === 'required')) ||
    (patch.calendar_only === true &&
      !existing.calendar_only &&
      (existing.point_value > 0 || existing.is_mandatory))
  ) {
    return 'requirements';
  }
  if (
    patch.shows_in_channel_id !== undefined &&
    patch.shows_in_channel_id !== (existing.shows_in_channel_id ?? null)
  ) {
    return 'showsIn';
  }
  if (!eventCarriesOfficerSettings(existing)) return null;
  const changes = <T>(
    sent: T | undefined,
    differs: (value: T) => boolean,
  ): boolean => sent !== undefined && differs(sent);
  if (
    changes(
      patch.others_invited,
      (value) => value !== eventOthersInvited(existing),
    ) ||
    changes(
      patch.no_base_role,
      (value) =>
        value !==
        (existing.no_base_role ??
          (eventOthersInvited(existing) ? null : 'not_invited')),
    ) ||
    changes(
      patch.optional_role_ids,
      (value) => !sameIds(value, picks?.optional ?? existing.optional_role_ids),
    ) ||
    changes(
      patch.excluded_role_ids,
      (value) =>
        !sameIds(value, picks?.not_invited ?? existing.excluded_role_ids),
    ) ||
    changes(
      patch.optional_user_ids,
      (value) => !sameIds(value, existing.optional_user_ids),
    ) ||
    changes(
      patch.excluded_user_ids,
      (value) => !sameIds(value, existing.excluded_user_ids),
    ) ||
    changes(
      patch.calendar_only,
      (value) => value !== (existing.calendar_only === true),
    )
  ) {
    return 'officerSet';
  }
  return null;
}

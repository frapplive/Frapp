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
 * have created. `EventService.assertMayUpdate` and `assertMayDelete` apply
 * the rule; the routes carry only `members:view`, because a route
 * permission can't say "or made this event".
 */

/** Who is refused what, each a 403 with its own code. */
export function eventEditRefusal(
  kind: 'notYours' | 'deleteNotYours' | 'requirements',
): NotAllowedError {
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
  }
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
 * Whether an edit from a creator without `events:update` would change who
 * must come or what the event is worth: its points, its everyone-required
 * switch, the roles or people it requires, or turning on On the calendar
 * only, which clears the points and the switch (#6098). Each is compared
 * with what is stored, so a form that resends the attendance rule unchanged
 * (it sends the role lists together when any list changes) still saves.
 * The required roles compare with the picks the stored rule was saved from
 * when there are any, since a tier in them is stored expanded into roles.
 */
export function editChangesRequirements(
  patch: UpdateEventInput,
  existing: Pick<
    Event,
    | 'point_value'
    | 'is_mandatory'
    | 'calendar_only'
    | 'required_role_ids'
    | 'required_user_ids'
    | 'attendance_picks'
  >,
): boolean {
  if (
    patch.point_value !== undefined &&
    patch.point_value !== existing.point_value
  ) {
    return true;
  }
  if (
    patch.is_mandatory !== undefined &&
    patch.is_mandatory !== existing.is_mandatory
  ) {
    return true;
  }
  if (
    patch.required_user_ids !== undefined &&
    !sameIds(patch.required_user_ids, existing.required_user_ids)
  ) {
    return true;
  }
  if (
    patch.required_role_ids !== undefined &&
    !sameIds(
      patch.required_role_ids,
      existing.attendance_picks?.required ?? existing.required_role_ids,
    )
  ) {
    return true;
  }
  return (
    patch.calendar_only === true &&
    !existing.calendar_only &&
    (existing.point_value > 0 || existing.is_mandatory)
  );
}

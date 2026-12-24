import type { Event } from '#domain/entities/event.entity';
import { RoleInclusions } from '#domain/utils/role-inclusions';
import { audienceOfEveryone } from '../../src/application/services/event-input';
import {
  BASE_ROLE,
  chapterInclusions,
  inclusionRole,
} from './inclusions.fixture';

/** A role an officer made and switched off for events, as for members abroad. */
export const EVENTS_OFF_ROLE = 'role-abroad';

/** An office: no base role, so holding only it includes nobody (#8816). */
export const OFFICE_ROLE = 'role-treasurer';

/** A chapter as it is made, with {@link EVENTS_OFF_ROLE} and an office. */
export function eventInclusions(): RoleInclusions {
  return chapterInclusions([
    inclusionRole(EVENTS_OFF_ROLE, { included_in_events: false }),
    inclusionRole(OFFICE_ROLE),
  ]);
}

/** The same chapter once an officer switches Events on for Alumni. */
export function alumniInEvents(): RoleInclusions {
  return new RoleInclusions([
    inclusionRole(BASE_ROLE.newMember, { system_key: 'NEW_MEMBER' }),
    inclusionRole(BASE_ROLE.actives, { system_key: 'MEMBER' }),
    inclusionRole(BASE_ROLE.alumni, { system_key: 'ALUMNI' }),
    inclusionRole(EVENTS_OFF_ROLE, { included_in_events: false }),
    inclusionRole(OFFICE_ROLE),
  ]);
}

/**
 * Whom a new event for everyone leaves out, by the roles each holds: what
 * every surface's proof runs through, `it.each(LEFT_OUT_OF_EVENTS)`.
 */
export const LEFT_OUT_OF_EVENTS: [who: string, roleIds: string[]][] = [
  ['an alum', [BASE_ROLE.alumni]],
  ['an alum who holds another role', [BASE_ROLE.alumni, OFFICE_ROLE]],
  ['a holder of a role with Events off', [BASE_ROLE.actives, EVENTS_OFF_ROLE]],
  ['a member with no base role', []],
  ['a member who only holds an office', [OFFICE_ROLE]],
];

type AudienceColumns = Pick<
  Event,
  'excluded_role_ids' | 'no_base_role' | 'base_role_ids' | 'unheld_role_ids'
>;

/**
 * The audience columns of an event for everyone made now, as `EventService`
 * writes them, so a surface's test reads the row the product stores.
 */
export function newEventAudience(
  inclusions: RoleInclusions = eventInclusions(),
): AudienceColumns {
  return audienceOfEveryone({ others_invited: true }, inclusions);
}

/**
 * The audience columns of an event for everyone made before the switches:
 * the migration lists the chapter's Alumni role, if it has one, and nothing
 * else changes.
 */
export function olderEventAudience(
  alumniRoleId: string | null = BASE_ROLE.alumni,
): AudienceColumns {
  return {
    excluded_role_ids: null,
    no_base_role: null,
    base_role_ids: null,
    unheld_role_ids: alumniRoleId === null ? [] : [alumniRoleId],
  };
}

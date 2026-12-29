/**
 * What each role of the synthetic chapter may do: the asker's own
 * permissions, and what its roles page says about everyone's.
 */
import { ALUMNUS, MEMBER, PRESIDENT, TREASURER } from '../cases/fixtures';
import { EXEC_ROLES, type SyntheticMember } from './roster';

const TREASURER_ONLY = new Set([
  'billing:view',
  'billing:manage',
  'points:adjust',
  'points:view_all',
  'reports:export',
]);

/** What a chair's custom role adds to the member defaults. Real permission names. */
const CHAIR_EXTRAS: Readonly<Record<string, string[]>> = {
  'Philanthropy Chair': ['service:approve'],
  // `events:view_attendance` (#6068) is what migration
  // `20261203212747_event_attendance_view.sql` gives every role holding
  // `events:update` or `tasks:manage`.
  'Social Chair': ['events:update', 'events:view_attendance'],
  'House Manager': ['tasks:manage', 'events:view_attendance'],
};

/**
 * A synthetic member's permissions. President, Treasurer, Everyone and
 * Alumni are the seeded roles' grants (`cases/fixtures.ts`). The other
 * officers get the Exec board tier without the Treasurer's own grants, and a
 * chair gets the member defaults plus the one thing the chair does. Those
 * two are this chapter's custom roles, not seeded ones.
 */
export function permissionsFor(
  person: Pick<SyntheticMember, 'role'>,
): string[] {
  if (person.role === 'President') return PRESIDENT.permissions;
  if (person.role === 'Treasurer') return TREASURER.permissions;
  if (person.role === 'Alumni') return ALUMNUS.permissions;
  if (EXEC_ROLES.has(person.role)) {
    return TREASURER.permissions.filter((p) => !TREASURER_ONLY.has(p));
  }
  return [...MEMBER.permissions, ...(CHAIR_EXTRAS[person.role] ?? [])];
}

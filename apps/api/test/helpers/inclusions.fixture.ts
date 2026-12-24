import type { RoleInclusionSource } from '@repo/validation';
import { RoleInclusions } from '#domain/utils/role-inclusions';

/** The id of each base role {@link chapterInclusions} knows. */
export const BASE_ROLE = {
  newMember: 'role-new-member',
  actives: 'role-actives',
  alumni: 'role-alumni',
} as const;

/** One role as the switches read it, all four on unless said (#8816). */
export function inclusionRole(
  id: string,
  over: Partial<RoleInclusionSource> = {},
): RoleInclusionSource {
  return {
    id,
    system_key: null,
    included_in_events: true,
    included_in_tasks: true,
    included_in_study_hours: true,
    included_in_points: true,
    ...over,
  };
}

/** The four switches off, as Alumni starts. */
export const ALL_OFF = {
  included_in_events: false,
  included_in_tasks: false,
  included_in_study_hours: false,
  included_in_points: false,
} as const;

/**
 * What `RbacService.inclusions` answers for a chapter as it is made: New
 * Member and Actives in everything, Alumni in nothing, plus `extra`. A member
 * holding none of {@link BASE_ROLE} is left out of all four.
 */
export function chapterInclusions(
  extra: readonly RoleInclusionSource[] = [],
): RoleInclusions {
  return new RoleInclusions([
    inclusionRole(BASE_ROLE.newMember, { system_key: 'NEW_MEMBER' }),
    inclusionRole(BASE_ROLE.actives, { system_key: 'MEMBER' }),
    inclusionRole(BASE_ROLE.alumni, { system_key: 'ALUMNI', ...ALL_OFF }),
    ...extra,
  ]);
}

/** A chapter whose roles leave nobody out: what a test that isn't about it reads. */
export function everyoneIncluded(): RoleInclusions {
  return new RoleInclusions([]);
}

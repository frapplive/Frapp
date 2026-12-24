import {
  ROLE_AREAS,
  ROLE_AREA_FIELDS,
  type RoleArea,
  type RoleInclusionSource,
} from '@repo/validation';
import { ALL_OFF, BASE_ROLE, inclusionRole } from './inclusions.fixture';

/** A custom role with one area's switch off, in every {@link inclusionCases} chapter. */
export const LEAVES_OUT = 'role-leaves-out';
/** An office with every switch on: no base role, so it includes nobody alone. */
export const OFFICE = 'role-office';

/** One member of a chapter, and whether what is for everyone includes them. */
export interface InclusionCase {
  who: string;
  /** The chapter's roles. */
  roles: RoleInclusionSource[];
  /** What the member holds. */
  roleIds: string[];
  included: boolean;
}

/**
 * Who `area` includes (#8816), member by member, for the specs of everything
 * that reads its switch: a chapter as the migration leaves it, one with no
 * Alumni role, Alumni switched on for `area` alone, a custom role switched off
 * for `area` alone, and members with no base role.
 */
export function inclusionCases(area: RoleArea): InclusionCase[] {
  const field = ROLE_AREA_FIELDS[area];
  const withoutAlumni = [
    inclusionRole(BASE_ROLE.newMember, { system_key: 'NEW_MEMBER' }),
    inclusionRole(BASE_ROLE.actives, { system_key: 'MEMBER' }),
    inclusionRole(OFFICE),
    inclusionRole(LEAVES_OUT, { [field]: false }),
  ];
  const alumni = inclusionRole(BASE_ROLE.alumni, {
    system_key: 'ALUMNI',
    ...ALL_OFF,
  });
  const roles = [...withoutAlumni, alumni];
  const alumniOn = [...withoutAlumni, { ...alumni, [field]: true }];
  // The same switches, but the ones that aren't `area`'s: they say nothing
  // about it.
  const othersOff = [
    ...withoutAlumni,
    inclusionRole('role-others-off', {
      ...Object.fromEntries(
        ROLE_AREAS.map((other) => [ROLE_AREA_FIELDS[other], other === area]),
      ),
    }),
  ];
  return [
    { who: 'an active', roles, roleIds: [BASE_ROLE.actives], included: true },
    {
      who: 'a new member',
      roles,
      roleIds: [BASE_ROLE.newMember],
      included: true,
    },
    {
      who: 'an Alumni holder',
      roles,
      roleIds: [BASE_ROLE.alumni],
      included: false,
    },
    {
      who: 'an Alumni holder with another role',
      roles,
      roleIds: [OFFICE, BASE_ROLE.alumni],
      included: false,
    },
    {
      who: 'an active in a chapter with no Alumni role',
      roles: withoutAlumni,
      roleIds: [BASE_ROLE.actives, OFFICE],
      included: true,
    },
    {
      who: 'an Alumni holder once it is switched on',
      roles: alumniOn,
      roleIds: [BASE_ROLE.alumni],
      included: true,
    },
    {
      who: 'an active holding a custom role with it off',
      roles,
      roleIds: [BASE_ROLE.actives, LEAVES_OUT],
      included: false,
    },
    {
      who: 'an active holding a custom role with only the others off',
      roles: othersOff,
      roleIds: [BASE_ROLE.actives, 'role-others-off'],
      included: true,
    },
    { who: 'a member with no role', roles, roleIds: [], included: false },
    {
      who: 'an officer with no base role',
      roles,
      roleIds: [OFFICE],
      included: false,
    },
  ];
}

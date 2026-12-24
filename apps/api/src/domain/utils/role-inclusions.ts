import {
  chapterBaseRoleIds,
  leftOutOf,
  roleIdsLeftOutOf,
  type LeftOutReason,
  type RoleArea,
  type RoleInclusionSource,
} from '@repo/validation';

/**
 * One chapter's answer to who is included in what is for everyone (#8816,
 * `role-inclusion.ts` in `@repo/validation`): its roles read once
 * (`RbacService.inclusions`), then asked about any number of members with no
 * further reads. Every limit on events, tasks, study hours and points asks
 * this and never a role's `system_key`.
 */
export class RoleInclusions {
  constructor(private readonly roles: readonly RoleInclusionSource[]) {}

  /** Why `area` leaves out a member holding `roleIds`, or null if it doesn't. */
  leftOutOf(
    area: RoleArea,
    roleIds: readonly string[] | null | undefined,
  ): LeftOutReason | null {
    return leftOutOf(this.roles, area, roleIds ?? []);
  }

  /** Whether `area` includes a member holding `roleIds`. */
  includes(
    area: RoleArea,
    roleIds: readonly string[] | null | undefined,
  ): boolean {
    return this.leftOutOf(area, roleIds) === null;
  }

  /** The roles whose switch for `area` is off. */
  offRoleIds(area: RoleArea): string[] {
    return roleIdsLeftOutOf(this.roles, area);
  }

  /** The chapter's New Member, Actives and Alumni roles. */
  get baseRoleIds(): string[] {
    return chapterBaseRoleIds(this.roles);
  }
}

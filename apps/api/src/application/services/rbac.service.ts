import { Inject, Injectable, Logger } from '@nestjs/common';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import { CHAPTER_GROUP_REPOSITORY } from '#domain/repositories/chapter-group.repository.interface';
import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import { groupKindOpensChannels } from '#domain/entities/chapter-group.entity';
import { Role, RoleTier } from '#domain/entities/role.entity';
import { Member } from '#domain/entities/member.entity';
import {
  highestRankedRole,
  isEveryoneRole,
  officeTitle,
  sortRolesByRank,
  tierPositionsOf,
  reservedRoleNameReason,
  permissionDefinition,
  permissionModuleLabel,
  NOT_SELF_ASSIGNABLE_CODE,
  SELF_ASSIGNABLE_REFUSAL_COPY,
  selfAssignableRefusal,
  EVERYONE_INCLUDED_CODE,
  ROLE_AREA_FIELDS,
  ROLE_INCLUSION_COPY,
  type RoleArea,
  type RoleAreaField,
  type RoleInclusion,
  isCouncilPermission,
  keysForRecruitmentModel,
  COUNCIL_SHARED_PERMISSIONS,
  listStillReads,
  nextRoleDisplayOrder,
  roleListKey,
  roleOrderWrites,
  rolesInList,
  EVERYONE_KEPT_PERMISSIONS,
  FRAPP_AI_PERMISSIONS,
} from '@repo/validation';
import {
  SystemPermissions,
  SystemRoleKeys,
  WILDCARD,
  type PermissionCatalogEntry,
} from '#domain/constants/permissions';
import { flattenPermissionSets } from '#domain/utils/permissions';
import { rankContextFrom, type RankContext } from '#domain/utils/rank-context';
import { RoleInclusions } from '#domain/utils/role-inclusions';
import { PG_CHECK_VIOLATION } from '#domain/constants/postgres-error-codes';
import { isAiEnabled } from '../../config/ai-config';
import {
  addedPermissions,
  canReach,
  OUTSIDE_TIERS_RANK,
  effectivePermissions,
  permissionsNotHeld,
  roleRank,
  tierPositions,
  type ActorReach,
} from '#domain/utils/role-rank';
import {
  accessHolderFromRoles,
  EMPTY_ACCESS_HOLDER,
  type ChannelAccessHolder,
} from '#domain/utils/channel-access';
import { withoutUndefined } from '#domain/utils/without-undefined';
import {
  ChapterAuditLogService,
  type AuditDiff,
} from './chapter-audit-log.service';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
  ServerError,
} from '#domain/errors/domain-error';

/** The four Included in switches' columns (#8816), in the page's order. */
const INCLUSION_FIELDS = Object.values(ROLE_AREA_FIELDS);

/** `target_type` of the rows the Roles tab's writers record (#2599). */
const AUDIT_TARGET_TYPE = 'role';

/**
 * What a role edit records: one from/to pair per changed field, except
 * `permissions`, which records what was added and what was removed. A matrix
 * toggle changes one permission, and the whole array twice would bury it.
 */
type RoleUpdateDiff = Partial<
  Record<
    | 'name'
    | 'color'
    | 'display_order'
    | 'mentionable'
    | 'tier_id'
    | 'permission_overrides'
    | 'self_assignable'
    | RoleAreaField,
    { from: unknown; to: unknown }
  >
> & { permissions?: { added: string[]; removed: string[] } };

/** What a role edit through `PATCH /v1/roles/:id` may change. */
export interface RoleChanges extends Partial<Record<RoleAreaField, boolean>> {
  name?: string;
  permissions?: string[];
  display_order?: number;
  color?: string | null;
  mentionable?: boolean;
  /** Move to this tier; `null` moves the role outside the tiers. */
  tier_id?: string | null;
  /**
   * Overrides to set (`true` on, `false` off) or clear (`null`), merged into
   * what the role has. Keys not listed are left as they are.
   */
  permission_overrides?: Record<string, boolean | null>;
  /**
   * Members may join and leave the role themselves (#4958); only a role safe
   * to pick (`selfAssignableRefusal`) may be marked.
   */
  self_assignable?: boolean;
}

/** Refusal when the target ranks at or above the caller (#4071). */
export const RANK_REFUSAL =
  'You can only change roles and tiers ranked below your own.';

/**
 * Refuse (400) a role marked self-assignable that isn't safe to pick (#4958):
 * on a save that marks or keeps it marked, and on a create that marks it.
 */
function assertSafeToPick(
  role: {
    system_key: string | null;
    tier_id: string | null;
    permissions: readonly string[];
  } & RoleInclusion,
): void {
  const refusal = selfAssignableRefusal(role);
  if (refusal) {
    throw new InvalidInputError({
      // SELF_ASSIGNABLE_KEYED_CODE, SELF_ASSIGNABLE_TIERED_CODE,
      // SELF_ASSIGNABLE_PERMISSIONS_CODE or SELF_ASSIGNABLE_LEAVES_OUT_CODE,
      // named so the error-code classification spec sees all four.
      code: refusal,
      message: SELF_ASSIGNABLE_REFUSAL_COPY[refusal],
    });
  }
}

/**
 * Refuse (400) a save that takes away a permission the Everyone role keeps
 * (#5820; `EVERYONE_KEPT_PERMISSIONS`): every member holds Everyone, so
 * without `members:view` a member with no base role is refused on chat, the
 * roster and events. Only a save that removes it is refused, so a chapter
 * whose Everyone already lacks it can still edit the role, and add it back.
 */
function assertEveryoneKeepsFloor(
  role: Pick<Role, 'system_key' | 'permissions'>,
  after: readonly string[],
): void {
  if (role.system_key !== SystemRoleKeys.EVERYONE) return;
  const removed = EVERYONE_KEPT_PERMISSIONS.filter(
    (permission) =>
      role.permissions.includes(permission) && !after.includes(permission),
  );
  if (removed.length > 0) {
    throw new InvalidInputError({
      code: 'role.everyone_fixed',
      message: `Every member keeps ${removed.join(', ')} through the Everyone role, so it can't be turned off there.`,
    });
  }
}

/**
 * Refuse (400) a switch turned off on the Everyone role (#8816): it is what
 * "everyone" is before a role leaves anyone out, so it has none
 * (`role-inclusion.ts`), and the row would say what nothing reads.
 */
function assertEveryoneIncluded(
  role: Pick<Role, 'system_key'>,
  data: RoleChanges,
): void {
  if (role.system_key !== SystemRoleKeys.EVERYONE) return;
  if (INCLUSION_FIELDS.some((field) => data[field] === false)) {
    throw new InvalidInputError({
      code: EVERYONE_INCLUDED_CODE,
      message: ROLE_INCLUSION_COPY.everyoneFixed,
    });
  }
}

/** The switches a save sends, without the ones it leaves alone. */
function inclusionOf(
  data: RoleChanges,
): Partial<Record<RoleAreaField, boolean>> {
  return Object.fromEntries(
    INCLUSION_FIELDS.filter((field) => data[field] !== undefined).map(
      (field) => [field, data[field]],
    ),
  );
}

/** Refusal when a write would grant what the caller does not hold (#4071). */
function grantRefusal(missing: readonly string[]): string {
  return `You can't give a role or tier a permission you don't have yourself: ${missing.join(', ')}.`;
}

/** Refuses (403) when `granted` holds a permission the caller lacks. */
export function assertPermissionsHeld(
  reach: ActorReach,
  granted: Iterable<string>,
): void {
  const missing = permissionsNotHeld(reach, granted);
  if (missing.length > 0) {
    throw new NotAllowedError(grantRefusal(missing));
  }
}

export type { RankContext } from '#domain/utils/rank-context';

/** The chapter's next-highest-ranked role that has at least one live holder,
 * once the (now-vacant) President role is excluded — the pool a presidency
 * claim may be made from. `null` when no other role has any members at all
 * (spec/behavior/rbac.md: "If no suitable member exists, Frapp support
 * intervenes"). */
interface EligibleClaimants {
  role: Role;
  memberIds: Set<string>;
}

/** Who just became President, and the role they now hold. */
export interface NewPresident {
  userId: string;
  roleId: string;
}

/** One chapter member's resolved access, from {@link RbacService.getChapterMemberAccess}. */
export interface ChapterMemberAccess {
  user_id: string;
  permissions: Set<string>;
  /**
   * The member's `role_ids` as stored (both rows' when a user has two), the
   * list the event read gate checks an invitation against (`isInvited`).
   */
  role_ids: string[];
  /**
   * Where the member's highest role sits among all the chapter's roles in
   * rank order (`sortRolesByRank`: wildcard, tier position, the role's order
   * in its tier, name), 0 for the top; `null` when they hold none. Lower
   * ranks higher. Without `withTiers`, the top role's `display_order`.
   */
  top_role_rank: number | null;
  /**
   * The member's highest-ranked live role (`highestRankedRole`), their title,
   * or `null` when none. Chat's member list orders readers by it; `everyone`
   * marks the chapter's Everyone role (#4191), which no list names, and
   * `title` is what the member is called: their highest-ranked office
   * (`officeTitle`, #7635), which may not be the top role, and `null` when
   * they hold none. Without `withTiers` only the President's wildcard role
   * counts as an office.
   */
  top_role: {
    id: string;
    name: string;
    title: string | null;
    everyone?: true;
  } | null;
  /**
   * The highest tier any of their roles sits in (the chapter's top tier for
   * the holder of the President's wildcard role), the heading chat's member
   * list files them under; `null` when none of their roles is in a tier, or
   * without `withTiers`.
   */
  top_tier: { id: string; name: string; position: number } | null;
  /** What the member holds for a channel's who-can-see and who-can-post lists (#3722). */
  channel_access: ChannelAccessHolder;
}

@Injectable()
export class RbacService {
  private readonly logger = new Logger(RbacService.name);

  constructor(
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(ROLE_TIER_REPOSITORY)
    private readonly tierRepo: IRoleTierRepository,
    private readonly chapterAuditLogService: ChapterAuditLogService,
    @Inject(CHAPTER_GROUP_REPOSITORY)
    private readonly groupRepo: IChapterGroupRepository,
  ) {}

  /**
   * The acting member's reach and the chapter's roles and tiers (#4071). A
   * caller with no membership, or whose roles are all gone, ranks outside the
   * tiers and holds nothing, so every rank rule refuses them.
   */
  async getRankContext(
    chapterId: string,
    userId: string,
  ): Promise<RankContext> {
    const [member, allRoles, allTiers] = await Promise.all([
      this.memberRepo.findByUserAndChapter(userId, chapterId),
      this.roleRepo.findByChapter(chapterId),
      this.tierRepo.findByChapter(chapterId),
    ]);
    return rankContextFrom(chapterId, member, allRoles, allTiers);
  }

  /**
   * `POST /v1/roles` for a member: {@link create} behind the rank rules. The
   * role may only go into a tier ranked below the caller, or outside the
   * tiers (below every tier, so refused to a caller who ranks there too),
   * and may only hold permissions the caller holds. `self_assignable: true`
   * creates it already marked (#5736), under the same rule as marking it
   * after (`assertSelfAssignableSave`): it must be safe to pick, and the
   * caller already holds what it carries.
   */
  async createAsMember(
    chapterId: string,
    actorUserId: string,
    data: Pick<
      RoleChanges,
      | 'name'
      | 'permissions'
      | 'display_order'
      | 'color'
      | 'mentionable'
      | 'self_assignable'
    > & { tier_id?: string | null },
  ): Promise<Role> {
    const context = await this.getRankContext(chapterId, actorUserId);
    if (!canReach(context.reach, OUTSIDE_TIERS_RANK)) {
      throw new NotAllowedError(RANK_REFUSAL);
    }
    const tierId = data.tier_id ?? null;
    let tierPermissions: readonly string[] = [];
    if (tierId !== null) {
      const tier = this.chapterTier(context, tierId);
      if (!canReach(context.reach, tier.position)) {
        throw new NotAllowedError(RANK_REFUSAL);
      }
      tierPermissions = tier.permissions;
    }
    // A role created with a list holds exactly that list (the database
    // records the difference from its tier as overrides); one created with
    // none takes its tier's.
    const listed = data.permissions ?? [];
    const holds = listed.length > 0 ? listed : tierPermissions;
    // Before the held check, so a reserved key reads as reserved, not as one
    // the caller lacks (#5933).
    await this.assertNoReservedPermissions(chapterId, listed);
    assertPermissionsHeld(context.reach, holds);
    if (data.self_assignable === true) {
      assertSafeToPick({
        system_key: null,
        tier_id: tierId,
        permissions: holds,
      });
    }
    return this.create(chapterId, actorUserId, {
      ...data,
      // Last in its list (#4596), from the roles already read for the rank
      // rules, so `create` needn't read them again.
      display_order: data.display_order ?? nextRoleDisplayOrder(context.roles),
      tier_id: tierId,
    });
  }

  /**
   * `PATCH /v1/roles/:id` for a member: {@link update} behind the rank rules.
   *
   * - The role must rank below the caller, and so must a tier it moves into.
   * - Nothing the role holds afterwards that it did not hold before may be a
   *   permission the caller lacks, and nor may an override switched on.
   * - `permissions` is a whole list (the Roles matrix and module pages send
   *   it); `tier_id` and `permission_overrides` edit the tier model. One
   *   request does one or the other, so its result is never ambiguous.
   */
  async updateAsMember(
    roleId: string,
    chapterId: string,
    actorUserId: string,
    data: RoleChanges,
  ): Promise<Role> {
    if (
      data.permissions !== undefined &&
      (data.tier_id !== undefined || data.permission_overrides !== undefined)
    ) {
      throw new InvalidInputError(
        'Send either permissions, or tier_id and permission_overrides, not both',
      );
    }
    for (const [permission, on] of Object.entries(
      data.permission_overrides ?? {},
    )) {
      if (
        permission.trim() === '' ||
        (on !== true && on !== false && on !== null)
      ) {
        throw new InvalidInputError(
          'permission_overrides maps a permission to true, false or null',
        );
      }
    }
    const context = await this.getRankContext(chapterId, actorUserId);
    const role = await this.roleInChapter(roleId, chapterId);
    if (!canReach(context.reach, roleRank(role, context.positions))) {
      throw new NotAllowedError(RANK_REFUSAL);
    }

    let tierId = role.tier_id;
    if (data.tier_id !== undefined) {
      tierId = data.tier_id;
      if (tierId !== null) {
        const tier = this.chapterTier(context, tierId);
        if (!canReach(context.reach, tier.position)) {
          throw new NotAllowedError(RANK_REFUSAL);
        }
      }
    }

    let overrides = role.permission_overrides ?? {};
    const switchedOn: string[] = [];
    if (data.permission_overrides !== undefined) {
      overrides = mergeOverrides(overrides, data.permission_overrides);
      for (const [permission, on] of Object.entries(
        data.permission_overrides,
      )) {
        if (on === true && role.permission_overrides?.[permission] !== true) {
          switchedOn.push(permission);
        }
      }
    }

    let after: readonly string[] = role.permissions;
    if (data.permissions !== undefined) {
      after = data.permissions;
    } else if (
      data.tier_id !== undefined ||
      data.permission_overrides !== undefined
    ) {
      const tier =
        tierId === null
          ? undefined
          : context.tiers.find((candidate) => candidate.id === tierId);
      after = effectivePermissions(tier?.permissions ?? [], overrides);
    }
    // Before the held checks, so a reserved key reads as reserved (#5933).
    await this.assertNoReservedPermissions(chapterId, [
      ...(data.permissions ?? []),
      ...Object.entries(data.permission_overrides ?? {})
        .filter(([, on]) => on === true)
        .map(([permission]) => permission),
    ]);
    assertPermissionsHeld(context.reach, [
      ...addedPermissions(role.permissions, after),
      ...switchedOn,
    ]);
    assertEveryoneKeepsFloor(role, after);
    assertEveryoneIncluded(role, data);
    this.assertSelfAssignableSave(context, role, data, tierId, after);

    const changes: Partial<Role> = {
      name: data.name,
      permissions: data.permissions,
      display_order: data.display_order,
      color: data.color,
      mentionable: data.mentionable,
      tier_id: data.tier_id,
      permission_overrides:
        data.permission_overrides === undefined ? undefined : overrides,
      self_assignable: data.self_assignable,
      ...inclusionOf(data),
    };
    return this.update(
      roleId,
      chapterId,
      actorUserId,
      withoutUndefined(changes),
    );
  }

  /**
   * The self-assignable rule on a role save (#4958). Marking a role needs it
   * safe after the save, and needs the caller to hold what it carries, since
   * marking hands the role to anyone who asks, as assigning it would
   * (`assertRolesWithinReach`). A save that would leave an already marked role
   * unsafe is refused unless it also unmarks it, so an officer never makes a
   * role everyone can pick into one that grants more without saying so. The
   * database refuses any write that slips past this (a save that read the
   * role before it was marked): the `roles_self_assignable_safe` and
   * `roles_self_assignable_included` checks, which `update` answers with 409.
   */
  private assertSelfAssignableSave(
    context: RankContext,
    role: Role,
    data: RoleChanges,
    tierId: string | null,
    after: readonly string[],
  ): void {
    const marked = data.self_assignable ?? role.self_assignable === true;
    if (!marked) return;
    assertSafeToPick({
      system_key: role.system_key,
      tier_id: tierId,
      permissions: after,
      // As they are after this save, so turning a switch off and marking the
      // role are refused together whichever is sent.
      ...Object.fromEntries(
        INCLUSION_FIELDS.map((field) => [field, data[field] ?? role[field]]),
      ),
    });
    if (data.self_assignable === true && role.self_assignable !== true) {
      assertPermissionsHeld(context.reach, after);
    }
  }

  /**
   * `POST /v1/roles/:id/join` and `/leave` (#4958): the caller adds a
   * self-assignable role to their own roles, or takes it off. The role must be
   * marked and safe both ways (#5650), checked here for the refusal's words and again by
   * `self_assign_role` under the role's lock, which answers for a role
   * unmarked, changed or deleted in between (409, reload).
   *
   * A join or leave that changes the caller's roles writes an exec-only audit
   * row (`role_self_joined` / `role_self_left`), not mirrored to
   * `#chapter-audit`: a role picker can draw a join from every member in an
   * afternoon. An officer's `PATCH /members/:id/roles` writes none; marking
   * and unmarking the role are in its `role_updated` row.
   */
  async setOwnSelfAssignableRole(
    chapterId: string,
    userId: string,
    roleId: string,
    join: boolean,
  ): Promise<{ role_ids: string[] }> {
    const role = await this.roleInChapter(roleId, chapterId);
    // Both ways need the role marked, and safe, which the database's
    // constraint keeps every marked role. A role an officer gave, or one an
    // officer has stopped offering, stays until an officer takes it off
    // (Paul, 2026-11-19, #5650; until then leaving took any unkeyed role
    // outside the tiers, #4958).
    const allowed =
      role.self_assignable === true && !selfAssignableRefusal(role);
    if (!allowed) {
      throw new NotAllowedError({
        code: NOT_SELF_ASSIGNABLE_CODE,
        message: join
          ? 'Officers give this role. Ask one if you need it.'
          : 'Officers take this role away. Ask one if you need it gone.',
      });
    }
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) throw new NotFoundError('Member not found');
    const result = await this.memberRepo.setSelfAssignedRole(
      chapterId,
      member.id,
      role.id,
      join,
    );
    if (result.outcome === 'no_member') {
      throw new NotFoundError('Member not found');
    }
    // An event that names a role invites its holders whatever their switches
    // say, as an officer's choice of who attends; someone left out of events
    // must not make that choice for themselves (#8816, spec/behavior/rbac.md
    // § Included in).
    if (result.outcome === 'left_out') {
      throw new NotAllowedError({
        code: NOT_SELF_ASSIGNABLE_CODE,
        message: 'Ask an officer for this role.',
      });
    }
    if (result.outcome !== 'ok' || !result.role_ids) {
      throw new ConflictError({
        code: NOT_SELF_ASSIGNABLE_CODE,
        message:
          'This role changed while you were saving. Reload and try again.',
      });
    }
    const id = role.id.toLowerCase();
    const holds = (ids: readonly string[]) =>
      ids.some((held) => held.toLowerCase() === id);
    if (holds(member.role_ids) !== holds(result.role_ids)) {
      await this.chapterAuditLogService.record({
        chapterId,
        actorUserId: userId,
        action: join ? 'role_self_joined' : 'role_self_left',
        targetType: AUDIT_TARGET_TYPE,
        targetId: role.id,
        diff: {
          member_id: {
            from: join ? null : member.id,
            to: join ? member.id : null,
          },
          // The role's name as it was, so Logs can name it after the role is
          // renamed or deleted (#5817).
          role_name: role.name,
        },
        memberVisible: false,
      });
    }
    return { role_ids: result.role_ids };
  }

  /**
   * Who may post a role picker in chat (`kind: 'role_picker'`, #4958), and
   * what it may list: a `roles:manage` holder, since the card hands out
   * roles as marking one does, and only roles marked Non-chapter business in
   * this chapter. A role unmarked after the post stays on the card as a row
   * nobody can join (`POST /v1/roles/:id/join` refuses it); one deleted
   * drops off it (`rolePickerRows`).
   */
  async assertMayPostRolePicker(
    chapterId: string,
    userId: string,
    roleIds: readonly string[],
  ): Promise<void> {
    const allowed = await this.memberHasAnyPermission(chapterId, userId, [
      SystemPermissions.ROLES_MANAGE,
    ]);
    if (!allowed) {
      throw new NotAllowedError(
        'Only officers who manage roles can post a role picker',
      );
    }
    const marked = new Set(
      (await this.roleRepo.findByChapter(chapterId))
        .filter((role) => role.self_assignable === true)
        .map((role) => role.id.toLowerCase()),
    );
    if (roleIds.some((id) => !marked.has(id.toLowerCase()))) {
      throw new InvalidInputError(
        'A role picker lists only roles members pick themselves (Non-chapter business). Reload and pick again.',
      );
    }
  }

  /** `DELETE /v1/roles/:id` for a member: only a role ranked below them. */
  async deleteAsMember(
    roleId: string,
    chapterId: string,
    actorUserId: string,
  ): Promise<void> {
    const context = await this.getRankContext(chapterId, actorUserId);
    const role = await this.roleInChapter(roleId, chapterId);
    if (!canReach(context.reach, roleRank(role, context.positions))) {
      throw new NotAllowedError(RANK_REFUSAL);
    }
    return this.delete(roleId, chapterId, actorUserId);
  }

  /**
   * `PUT /v1/roles/order` (#4596): one list's roles (a tier's, the roles
   * outside the tiers, or the ones members pick themselves; `roleListKey`) in
   * their new order, written in one transaction, so a Move up or Move down
   * either fully applies or fully fails. Which orders change is
   * `roleOrderWrites`, the rule both apps plan a step with. Every role whose
   * order changes must rank below the caller (the rank rules), so a chair
   * can't reorder the chairs' own tier.
   *
   * `previousRoleIds` is the list as the caller planned from it. A move
   * planned from a page another officer has since reordered, added to or
   * moved a role out of is refused (409), never written over the newer order;
   * `reorder_roles` checks the list again under its lock.
   *
   * Order is not cosmetic: it breaks ties within a tier, so it can change
   * which of a member's roles names their title and paints their name, and
   * whose holders may claim a vacant presidency (`resolveEligibleClaimants`).
   * The rank rules above are what keep that in the caller's reach. 400 when
   * the ids aren't one list or name the Everyone role.
   */
  async reorderAsMember(
    chapterId: string,
    actorUserId: string,
    roleIds: string[],
    previousRoleIds: string[],
  ): Promise<Role[]> {
    const context = await this.getRankContext(chapterId, actorUserId);
    const stale = () =>
      new ConflictError(
        "The chapter's roles changed since this page loaded. Reload and try again.",
      );
    // Stored ids are lower-case; a request's may not be.
    const asked = roleIds.map((id) => id.toLowerCase());
    const seen = previousRoleIds.map((id) => id.toLowerCase());
    const byId = new Map(context.roles.map((role) => [role.id, role]));
    const named = asked.map((id) => byId.get(id));
    if (named.some((role) => role === undefined)) throw stale();
    const askedRoles = named as Role[];
    if (askedRoles.length === 0 || askedRoles.some(isEveryoneRole)) {
      throw new InvalidInputError(
        'role_ids must list the roles of one list, without the Everyone role',
      );
    }
    const tierIds = new Set(context.tiers.map((tier) => tier.id));
    const key = roleListKey(askedRoles[0], tierIds);
    if (askedRoles.some((role) => roleListKey(role, tierIds) !== key)) {
      throw new InvalidInputError('role_ids must all be in one list');
    }
    const list = rolesInList(context.roles, tierIds, key);
    const askedIds = new Set(asked);
    if (
      askedIds.size !== asked.length ||
      list.length !== asked.length ||
      list.some((role) => !askedIds.has(role.id)) ||
      !listStillReads(list, seen)
    ) {
      throw stale();
    }

    const writes = roleOrderWrites(list, asked);
    if (writes.length === 0) return askedRoles;
    for (const write of writes) {
      const role = byId.get(write.id)!;
      if (!canReach(context.reach, roleRank(role, context.positions))) {
        throw new NotAllowedError(RANK_REFUSAL);
      }
    }

    const written = await this.roleRepo.reorder(chapterId, writes, list);
    if (written === 'stale') throw stale();
    const after = new Map(written.map((role) => [role.id, role]));
    const names = (ids: string[]) => ids.map((id) => byId.get(id)!.name);
    await this.chapterAuditLogService.record({
      chapterId,
      actorUserId,
      action: 'roles_reordered',
      targetType: AUDIT_TARGET_TYPE,
      targetId: null,
      diff: {
        order: { from: names(seen), to: names(asked) },
      } satisfies AuditDiff,
    });
    return askedRoles.map((role) => after.get(role.id) ?? role);
  }

  /** One of the chapter's tiers, or 400: a tier id is caller-supplied. */
  private chapterTier(context: RankContext, tierId: string): RoleTier {
    const tier = context.tiers.find((candidate) => candidate.id === tierId);
    if (!tier) {
      throw new InvalidInputError(
        "tier_id must name one of this chapter's tiers",
      );
    }
    return tier;
  }

  /** 400 when `tierId` ranks above the tier holding the Actives role. */
  private async assertNotAboveEveryone(
    chapterId: string,
    tierId: string,
  ): Promise<void> {
    const [roles, tiers] = await Promise.all([
      this.roleRepo.findByChapter(chapterId),
      this.tierRepo.findByChapter(chapterId),
    ]);
    const actives = roles.find((r) => r.system_key === SystemRoleKeys.MEMBER);
    const floor = tiers.find((t) => t.id === actives?.tier_id);
    const target = tiers.find((t) => t.id === tierId);
    if (floor && target && target.position < floor.position) {
      throw new InvalidInputError({
        code: 'role.below_everyone',
        message: `New Member and Alumni stay at or below the ${actives?.name ?? 'Actives'} tier.`,
      });
    }
  }

  /** The role, 404 when there is none and 403 when it is another chapter's. */
  private async roleInChapter(
    roleId: string,
    chapterId: string,
  ): Promise<Role> {
    const role = await this.roleRepo.findById(roleId);
    if (!role) throw new NotFoundError('Role not found');
    if (role.chapter_id !== chapterId)
      throw new NotAllowedError('Role not in current chapter');
    return role;
  }

  async findByChapter(chapterId: string): Promise<Role[]> {
    return this.roleRepo.findByChapter(chapterId);
  }

  /**
   * `school-layer.md` § 4.2 rule 3 (#5933): a chapter's role or tier write
   * refuses a `council:` string, `400 roles.permission.reserved`. A council
   * key gates only council routes, which refuse a chapter by kind, so in a
   * chapter it would be a switch that does nothing. The chapter is read only
   * when the list holds such a string.
   */
  async assertNoReservedPermissions(
    chapterId: string,
    permissions: Iterable<string>,
  ): Promise<void> {
    const reserved = [...permissions].filter(isCouncilPermission);
    if (reserved.length === 0) return;
    const chapter = await this.chapterRepo.findById(chapterId);
    if (chapter?.kind === 'council') {
      // A council whose model is `none` holds no `council-recruitment` key
      // (`council-types.md` § Default role titles), and its catalog offers
      // none, so a write that adds one is refused the same way.
      const model = chapter.recruitment_model ?? 'none';
      const refused = reserved.filter(
        (key) => keysForRecruitmentModel([key], model).length === 0,
      );
      if (refused.length === 0) return;
      throw new InvalidInputError({
        code: 'roles.permission.reserved',
        message: `This council doesn't run recruitment, so its roles can't hold ${refused.join(', ')}.`,
      });
    }
    throw new InvalidInputError({
      code: 'roles.permission.reserved',
      message: `Only a council's roles can hold ${reserved.join(', ')}.`,
    });
  }

  async create(
    chapterId: string,
    actorUserId: string,
    data: Partial<Role>,
  ): Promise<Role> {
    await this.assertNoReservedPermissions(chapterId, data.permissions ?? []);
    // Only the seeded President role may carry the wildcard: letting
    // `roles:manage` mint a new `*` role would bypass the presidency-transfer
    // safeguard entirely (spec/behavior/rbac.md).
    if (data.permissions?.includes(WILDCARD)) {
      throw new InvalidInputError(
        'New roles cannot carry the wildcard (*) permission; use the presidency-transfer flow instead',
      );
    }

    assertNotReservedMentionName(data.name);
    const existing = await this.roleRepo.findByChapterAndName(
      chapterId,
      data.name!,
    );
    if (existing)
      throw new ConflictError('Role name already exists in this chapter');

    const role = await this.roleRepo.create({
      ...data,
      // A new role goes last in its list, never first at the column's `0`
      // (#4596): after every role in the chapter, since `display_order` is
      // one chapter-wide number that each list reads in order.
      display_order:
        data.display_order ??
        nextRoleDisplayOrder(await this.roleRepo.findByChapter(chapterId)),
      chapter_id: chapterId,
      is_system: false,
      // A caller-supplied `system_key` would let `roles:manage` mint a role
      // that impersonates a seeded one: claiming ALUMNI would list its holders
      // as alumni. Custom roles never carry a key.
      system_key: null,
    });
    await this.chapterAuditLogService.record({
      chapterId,
      actorUserId,
      action: 'role_created',
      targetType: AUDIT_TARGET_TYPE,
      targetId: role.id,
      diff: { role: { from: null, to: role } } satisfies AuditDiff,
    });
    return role;
  }

  /**
   * Writes one `role_updated` row naming the fields that changed, or none when
   * the saved row matches the old one: a PATCH that re-sends what the role
   * already holds changed nothing a member would want in `#chapter-audit`.
   */
  async update(
    roleId: string,
    chapterId: string,
    actorUserId: string,
    data: Partial<Role>,
  ): Promise<Role> {
    const role = await this.roleRepo.findById(roleId);
    if (!role) throw new NotFoundError('Role not found');
    if (role.chapter_id !== chapterId)
      throw new NotAllowedError('Role not in current chapter');

    // Only what this write adds can be refused: a list, or overrides it
    // switches on.
    await this.assertNoReservedPermissions(chapterId, [
      ...(data.permissions ?? []),
      ...Object.entries(data.permission_overrides ?? {})
        .filter(([, on]) => on === true)
        .map(([permission]) => permission),
    ]);

    // An update may keep a wildcard the role already holds (the President
    // role's permissions stay editable) but may never introduce one — that
    // would mint a second wildcard holder outside the transfer flow.
    if (
      data.permissions?.includes(WILDCARD) &&
      !role.permissions.includes(WILDCARD)
    ) {
      throw new InvalidInputError(
        'The wildcard (*) permission cannot be added to a role; use the presidency-transfer flow instead',
      );
    }

    // Nor may the seeded President role lose its wildcard: with introduction
    // blocked above, a strip would be unrecoverable through the API and leave
    // the chapter without any wildcard holder (spec/behavior/rbac.md — the
    // President role always carries `*`). Legacy non-system roles carrying a
    // pre-validation `*` stay strippable, as that is their cleanup path.
    if (
      role.is_system &&
      role.permissions.includes(WILDCARD) &&
      data.permissions &&
      !data.permissions.includes(WILDCARD)
    ) {
      throw new InvalidInputError(
        'The President role must keep the wildcard (*) permission; use the presidency-transfer flow to move it',
      );
    }

    // The wildcard is an override on the President role (#4071); it moves only
    // through presidency transfer, so no override write may add, remove or
    // flip it.
    if (
      data.permission_overrides !== undefined &&
      data.permission_overrides[WILDCARD] !==
        role.permission_overrides?.[WILDCARD]
    ) {
      throw new InvalidInputError(
        'The wildcard (*) permission cannot be set or cleared as an override; use the presidency-transfer flow instead',
      );
    }

    // The Everyone role is the floor every member holds: it keeps its name,
    // which `@everyone` reads, and stays outside the tiers, so no tier lends
    // every member more than the chapter gave Everyone itself. Its
    // permissions and its `@everyone` switch stay editable, except that it
    // keeps `members:view` (`assertEveryoneKeepsFloor` in `updateAsMember`).
    if (role.system_key === SystemRoleKeys.EVERYONE) {
      if (data.name !== undefined && data.name !== role.name) {
        throw new InvalidInputError({
          code: 'role.everyone_fixed',
          message: 'The Everyone role keeps its name.',
        });
      }
      if (data.tier_id !== undefined && data.tier_id !== null) {
        throw new InvalidInputError({
          code: 'role.everyone_fixed',
          message: 'The Everyone role stays outside the tiers.',
        });
      }
    } else if (data.name && data.name !== role.name) {
      assertNotReservedMentionName(data.name);
    }

    // The Actives role (the seeded Member role) stays in its tier: it is
    // where actives rank and where presidency's claim walk and the tier
    // reorder's floor stop, and outside the tiers it would rank below New
    // members. The one move left open brings it to where it belongs: into a
    // tier when it sits outside them.
    if (
      role.system_key === SystemRoleKeys.MEMBER &&
      data.tier_id !== undefined &&
      data.tier_id !== role.tier_id &&
      !(role.tier_id === null && data.tier_id !== null)
    ) {
      throw new InvalidInputError({
        code: 'role.everyone_fixed',
        message: `The ${role.name} role stays in its tier.`,
      });
    }

    // New Member and Alumni rank at or below Everyone (#4548): neither moves
    // into a tier above the Everyone role's, as no tier reorder lifts theirs
    // there (`reorder_role_tiers`).
    if (
      (role.system_key === SystemRoleKeys.NEW_MEMBER ||
        role.system_key === SystemRoleKeys.ALUMNI) &&
      data.tier_id !== undefined &&
      data.tier_id !== null &&
      data.tier_id !== role.tier_id
    ) {
      await this.assertNotAboveEveryone(chapterId, data.tier_id);
    }

    if (data.name && data.name !== role.name) {
      const existing = await this.roleRepo.findByChapterAndName(
        role.chapter_id,
        data.name,
      );
      if (existing)
        throw new ConflictError('Role name already exists in this chapter');
    }

    // `system_key` is the identity every authorization and lifecycle lookup
    // resolves on, so it is immutable through the API: moving or clearing it
    // would reintroduce exactly the detach-by-rename hole it was added to
    // close. Renaming a system role stays allowed — it is now only a relabel.
    const updatable = { ...data };
    delete updatable.system_key;

    // Nothing to write (FRAPP-API-1T): the web role page's Save role sends
    // only the fields that changed, so an untouched save arrives as `{}`.
    // PostgREST answers an empty PATCH with no rows, which `.single()` turns
    // into a 500; the role is already as asked, so it comes back as it is,
    // with no audit row, as `RoleTierService.update` does for a tier.
    if (Object.keys(updatable).length === 0) return role;

    let updated: Role;
    try {
      updated = await this.roleRepo.update(roleId, updatable);
    } catch (error) {
      // `roles_self_assignable_safe` (#4958) and `_included` (#8816): this
      // save read the role unmarked, and an officer marked it before the
      // write landed. Writing it would hand the members who joined since a
      // permission they never picked, or leave them out of something, so it
      // is refused and the officer reloads.
      if (
        (error as { code?: string }).code === PG_CHECK_VIOLATION &&
        /roles_self_assignable_(safe|included)/.test((error as Error).message)
      ) {
        throw new ConflictError({
          code: NOT_SELF_ASSIGNABLE_CODE,
          message:
            'Members started picking this role while you were saving. Reload and try again.',
        });
      }
      throw error;
    }
    const diff = diffRole(role, updated);
    if (Object.keys(diff).length > 0) {
      await this.chapterAuditLogService.record({
        chapterId,
        actorUserId,
        action: 'role_updated',
        targetType: AUDIT_TARGET_TYPE,
        targetId: roleId,
        // The role's name after the edit, so Logs names the role when the
        // edit left its name alone (#5817).
        diff: { ...diff, role_name: updated.name },
      });
    }
    return updated;
  }

  async delete(
    roleId: string,
    chapterId: string,
    actorUserId: string,
  ): Promise<void> {
    const role = await this.roleRepo.findById(roleId);
    if (!role) throw new NotFoundError('Role not found');
    if (role.chapter_id !== chapterId)
      throw new NotAllowedError('Role not in current chapter');
    if (role.is_system) throw new NotAllowedError('Cannot delete system roles');

    // One transaction (#4547): the id leaves every holder's role_ids. The
    // Everyone role stays on each row, so nobody is locked out by a delete.
    const deletion = await this.roleRepo.delete(chapterId, roleId);
    if (!deletion) throw new NotFoundError('Role not found');
    await this.chapterAuditLogService.record({
      chapterId,
      actorUserId,
      action: 'role_deleted',
      targetType: AUDIT_TARGET_TYPE,
      targetId: roleId,
      diff: {
        role: { from: role, to: null },
        ...(deletion.strippedMemberIds.length > 0 && {
          removed_from_member_ids: {
            from: deletion.strippedMemberIds,
            to: null,
          },
        }),
      } satisfies AuditDiff,
    });
  }

  async transferPresidency(
    chapterId: string,
    currentMemberId: string,
    targetMemberId: string,
  ): Promise<NewPresident> {
    if (currentMemberId === targetMemberId) {
      // A self-transfer would strip then re-add the wildcard role on the same
      // row — a no-op the RPC would otherwise report as success.
      throw new InvalidInputError(
        'Cannot transfer presidency to the current President',
      );
    }

    const currentMember = await this.memberRepo.findById(currentMemberId);
    const targetMember = await this.memberRepo.findById(targetMemberId);

    if (!currentMember || !targetMember) {
      throw new NotFoundError('Member not found');
    }

    if (targetMember.chapter_id !== chapterId) {
      throw new InvalidInputError('Target member is not in this chapter');
    }

    if (currentMember.chapter_id !== chapterId) {
      throw new InvalidInputError('Current member is not in this chapter');
    }

    const roles = await this.roleRepo.findByChapter(chapterId);
    const presidentRole = this.findPresidentRole(roles);

    if (!presidentRole) {
      throw new NotFoundError('President role not found');
    }

    const currentHasPresident = currentMember.role_ids.includes(
      presidentRole.id,
    );
    if (!currentHasPresident) {
      throw new NotAllowedError(
        'Only the current President can transfer presidency',
      );
    }

    // Persist the removal from the current President and the addition to the
    // target in a single DB transaction (the `transfer_presidency` RPC), so a
    // partial failure can never leave the chapter with zero or two Presidents.
    const transferred = await this.memberRepo.transferPresidencyAtomic(
      chapterId,
      currentMember.id,
      targetMember.id,
      presidentRole.id,
    );

    // `false` => the current President no longer holds the wildcard role in the
    // chapter (a concurrent transfer already moved it, or the membership was
    // stale between the read above and this write). Same outcome as the
    // in-memory guard: only the current President can transfer presidency.
    if (!transferred) {
      throw new NotAllowedError(
        'Only the current President can transfer presidency',
      );
    }

    await this.chapterAuditLogService.record({
      chapterId,
      actorUserId: currentMember.user_id,
      action: 'presidency_transferred',
      targetType: 'chapter',
      targetId: chapterId,
      diff: {
        ...({
          president_member_id: { from: currentMember.id, to: targetMember.id },
        } satisfies AuditDiff),
        // The new President's `users.id`, so Logs can name who took over
        // (#5817): a member id resolves to no one once they leave.
        user_id: targetMember.user_id,
      },
    });
    return { userId: targetMember.user_id, roleId: presidentRole.id };
  }

  /** Resolve the chapter's seeded President role by identity (wildcard-carrying
   * system role) rather than `system_key`, matching {@link transferPresidency}:
   * the legacy `system_key` backfill gap (spec/behavior/rbac.md — a chapter
   * that renamed a system role before the backfill has no key on it) means
   * `system_key` alone cannot be trusted to find every chapter's President. */
  private findPresidentRole(roles: Role[]): Role | undefined {
    return roles.find((r) => r.is_system && r.permissions.includes(WILDCARD));
  }

  /**
   * The members who may claim a vacant presidency: the holders of the
   * highest-ranked role, by tier (`display_order` breaks ties within a tier),
   * that has a live holder, skipping the President role. That is "the next
   * member with the highest-ranked **admin** role" in spec/behavior/rbac.md,
   * read from the chapter's own tiers rather than a hardcoded key list.
   *
   * Only roles in a tier ranked above the Everyone role's (the seeded Member
   * role, by `system_key`) are candidates: roles at or below it are the
   * ordinary-member baseline, and without the floor a chapter with every
   * officer seat empty would let any member claim the wildcard. New Member
   * and Alumni are never candidates, whatever tier they sit in (#4548). A
   * role outside the tiers never is either. Returns `null` (the
   * support-fallback case) when nobody qualifies or the Everyone role can't
   * be resolved (the legacy backfill gap): this decision grants `*`, so it
   * fails closed rather than dropping the floor.
   */
  private async resolveEligibleClaimants(
    chapterId: string,
    roles: Role[],
    presidentRole: Role,
  ): Promise<EligibleClaimants | null> {
    const memberRole = roles.find(
      (r) => r.system_key === SystemRoleKeys.MEMBER,
    );
    if (!memberRole) return null;

    // Ranked by tier, not by `display_order`, which a `roles:manage` holder
    // can set on a role below them (#4071): an empty role outside the tiers
    // at display_order 0 would otherwise make its holder the only claimant.
    // Only roles in a tier ranked above the Everyone role's (the seeded
    // Member role, #4191) are candidates; display_order breaks ties within a
    // tier. Everyone can't leave its tier (`update`), so the floor stays:
    // outside the tiers it would rank below every tier and open the claim to
    // the Members and New members tiers.
    const positions = tierPositions(
      await this.tierRepo.findByChapter(chapterId),
    );
    const memberRank = roleRank(memberRole, positions);
    const candidateRoles = roles
      .filter((r) => {
        const rank = roleRank(r, positions);
        return (
          r.id !== presidentRole.id &&
          r.id !== memberRole.id &&
          // Floored on the keys too (#4548): the tier reorder refuses to lift
          // New members or Alumni above Everyone, and this holds even if a
          // role edit moves one of them into a higher tier.
          r.system_key !== SystemRoleKeys.NEW_MEMBER &&
          r.system_key !== SystemRoleKeys.ALUMNI &&
          Number.isFinite(rank) &&
          rank < memberRank
        );
      })
      .sort(
        (a, b) =>
          roleRank(a, positions) - roleRank(b, positions) ||
          a.display_order - b.display_order,
      );
    if (!candidateRoles.length) return null;

    const members = await this.memberRepo.findByChapter(chapterId);
    for (const role of candidateRoles) {
      const memberIds = new Set(
        members.filter((m) => m.role_ids.includes(role.id)).map((m) => m.id),
      );
      if (memberIds.size > 0) return { role, memberIds };
    }
    return null;
  }

  /**
   * Set after the member holding the wildcard-carrying President role is
   * removed from the chapter (`MemberService.remove`) or their account is
   * anonymized (`AccountDeletionService`) — the two orphaning causes
   * spec/behavior/rbac.md's Presidency Transfer "Edge case" names. A no-op
   * when the removed member did not hold the President role, or the chapter
   * has none (a chapter mid-onboarding, or one whose seeded roles were
   * otherwise never created).
   *
   * `actorUserId` is null when the caller is the system itself (account
   * deletion has no acting member), matching {@link ChapterAuditLogService}'s
   * contract.
   */
  async flagIfPresidentRemoved(
    chapterId: string,
    removedMemberRoleIds: string[],
    actorUserId: string | null,
  ): Promise<void> {
    if (!removedMemberRoleIds.length) return;

    const roles = await this.roleRepo.findByChapter(chapterId);
    const presidentRole = this.findPresidentRole(roles);
    if (!presidentRole || !removedMemberRoleIds.includes(presidentRole.id)) {
      return;
    }

    await this.chapterRepo.update(chapterId, { needs_president: true });
    await this.chapterAuditLogService.record({
      chapterId,
      actorUserId,
      action: 'president_orphaned',
      targetType: 'chapter',
      targetId: chapterId,
      diff: {},
    });
  }

  /**
   * Whether `memberId` may claim the chapter's vacant presidency right now,
   * for the Roles page's claim banner (rendered to every member, since the
   * eligible claimant is by definition not the outgoing President and is
   * often not a `roles:manage` holder either).
   */
  async getPresidencyClaimStatus(
    chapterId: string,
    memberId: string,
  ): Promise<{
    needs_president: boolean;
    eligible: boolean;
    next_role_name: string | null;
  }> {
    const chapter = await this.chapterRepo.findById(chapterId);
    if (!chapter) throw new NotFoundError('Chapter not found');
    if (!chapter.needs_president) {
      return { needs_president: false, eligible: false, next_role_name: null };
    }

    const roles = await this.roleRepo.findByChapter(chapterId);
    const presidentRole = this.findPresidentRole(roles);
    if (!presidentRole) {
      return { needs_president: true, eligible: false, next_role_name: null };
    }

    const eligible = await this.resolveEligibleClaimants(
      chapterId,
      roles,
      presidentRole,
    );
    return {
      needs_president: true,
      eligible: eligible?.memberIds.has(memberId) ?? false,
      next_role_name: eligible?.role.name ?? null,
    };
  }

  /**
   * Claim the chapter's vacant presidency. Only reachable when
   * `chapters.needs_president` is set and `claimingMemberId` holds the
   * chapter's next-highest-ranked role with a live member — see
   * {@link resolveEligibleClaimants}. The actual role grant is atomic
   * (`claim_presidency` RPC via {@link IMemberRepository.claimPresidencyAtomic}),
   * so two eligible members racing to claim resolve to exactly one winner.
   */
  async claimPresidency(
    chapterId: string,
    claimingMemberId: string,
  ): Promise<NewPresident> {
    const chapter = await this.chapterRepo.findById(chapterId);
    if (!chapter) throw new NotFoundError('Chapter not found');
    if (!chapter.needs_president) {
      throw new InvalidInputError('This chapter does not need a new President');
    }

    const claimingMember = await this.memberRepo.findById(claimingMemberId);
    if (!claimingMember || claimingMember.chapter_id !== chapterId) {
      throw new NotFoundError('Member not found');
    }

    const roles = await this.roleRepo.findByChapter(chapterId);
    const presidentRole = this.findPresidentRole(roles);
    if (!presidentRole) {
      throw new NotFoundError('President role not found');
    }

    const eligible = await this.resolveEligibleClaimants(
      chapterId,
      roles,
      presidentRole,
    );
    if (!eligible || !eligible.memberIds.has(claimingMemberId)) {
      throw new NotAllowedError(
        "Only a member holding the chapter's next-highest-ranked role can claim the presidency",
      );
    }

    const claimed = await this.memberRepo.claimPresidencyAtomic(
      chapterId,
      claimingMemberId,
      eligible.role.id,
      presidentRole.id,
    );
    if (!claimed) {
      throw new ConflictError(
        'This chapter no longer needs a new President — someone else already claimed it',
      );
    }

    await this.chapterAuditLogService.record({
      chapterId,
      actorUserId: claimingMember.user_id,
      action: 'presidency_claimed',
      targetType: 'chapter',
      targetId: chapterId,
      diff: { claimed_by_member_id: claimingMemberId },
    });
    return { userId: claimingMember.user_id, roleId: presidentRole.id };
  }

  /**
   * Every system permission with the registry's words for it. `key` is the
   * API constant's name, kept because clients already key on it; the label,
   * description, module and scope come from `PERMISSION_REGISTRY`.
   */
  async getPermissionsCatalog(
    chapterId: string,
  ): Promise<PermissionCatalogEntry[]> {
    // The catalog filters by tenant kind (#5933, `school-layer.md` § 5.1): a
    // chapter gets chapter keys; a council its own keys, less the
    // `council-recruitment` ones when its model is `none`, plus the chapter
    // keys it shares.
    const chapter = await this.chapterRepo.findById(chapterId);
    if (!chapter) throw new NotFoundError('Chapter not found');
    const isCouncil = chapter.kind === 'council';
    const model = chapter.recruitment_model ?? 'none';
    const servesTenant = (value: string): boolean =>
      isCouncil
        ? COUNCIL_SHARED_PERMISSIONS.has(value) ||
          (isCouncilPermission(value) &&
            keysForRecruitmentModel([value], model).length > 0)
        : !isCouncilPermission(value);
    // With the server's AI switch off, a role editor reads exactly as it did
    // before the AI permissions existed.
    const offered = Object.entries(SystemPermissions).filter(
      ([, value]) =>
        servesTenant(value) &&
        (isAiEnabled() || !FRAPP_AI_PERMISSIONS.has(value)),
    );
    return offered.map(([key, value]) => {
      const definition = permissionDefinition(value);
      if (!definition) {
        // `permissions.spec.ts` pins the two lists together, so this is a
        // build that skipped its tests.
        throw new ServerError(`Permission ${value} has no registry entry`);
      }
      return {
        key,
        ...definition,
        module_label: permissionModuleLabel(definition.module),
      };
    });
  }

  async memberHasAnyPermission(
    chapterId: string,
    userId: string,
    permissions: string[],
  ): Promise<boolean> {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    const userPermissions = await this.resolvePermissionSet(chapterId, member);
    if (userPermissions.has(WILDCARD)) return true;
    return permissions.some((p) => userPermissions.has(p));
  }

  /**
   * Who the chapter's roles include in what is for everyone (#8816,
   * `spec/behavior/rbac.md` § Included in): its roles read once, for any
   * number of members. Every limit on events, tasks, study hours and points
   * asks this, never whether someone is an alum.
   */
  async inclusions(chapterId: string): Promise<RoleInclusions> {
    return new RoleInclusions(await this.roleRepo.findByChapter(chapterId));
  }

  /**
   * Whether `area` includes `userId` in what is for everyone. Someone who is
   * no longer a member is included, so callers fall through to their own
   * membership and permission checks.
   */
  async isIncluded(
    chapterId: string,
    userId: string,
    area: RoleArea,
  ): Promise<boolean> {
    const [member, inclusions] = await Promise.all([
      this.memberRepo.findByUserAndChapter(userId, chapterId),
      this.inclusions(chapterId),
    ]);
    return !member || inclusions.includes(area, member.role_ids);
  }

  /**
   * Id of the chapter's Alumni role, or `null` when it has none. It says who
   * is listed as an alum (the Directory, their own card, counts); it limits
   * nothing (#8816). What someone is left out of is {@link inclusions}.
   *
   * Resolves on `system_key`, so renaming the role doesn't detach it.
   */
  async getAlumniRoleId(chapterId: string): Promise<string | null> {
    const alumniRole = await this.roleRepo.findByChapterAndSystemKey(
      chapterId,
      SystemRoleKeys.ALUMNI,
    );
    return alumniRole?.id ?? null;
  }

  /**
   * Resolve a caller's effective permission set for a chapter.
   *
   * Mirrors the flattening logic in `PermissionsGuard` so web and mobile
   * clients can render permission-aware UI (hide nav items, disable actions,
   * route users to `/no-access`) without making one request per role or
   * duplicating RBAC rules in client code. Wildcard `*` passes through so the
   * caller can short-circuit rendering for Presidents. Role ids resolve within
   * `chapterId`, as in the guard, so what the client renders can never be
   * widened by a role id belonging to another chapter.
   */
  async getEffectivePermissions(
    chapterId: string,
    userId: string,
  ): Promise<string[]> {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    const set = await this.resolvePermissionSet(chapterId, member);
    return Array.from(set).sort();
  }

  /**
   * What a member holds for channel lists (#3722): their roles in this chapter,
   * their tiers, `*`, whether one is the Alumni role, and whether one carries
   * `members:view` (#5643). One read of `roles`, re-scoped to the chapter, so
   * a stale or foreign id in `role_ids` contributes nothing. Every chat
   * channel decision reads it, since `members:view` decides each one.
   *
   * `withGroups` adds the groups they are in (#4076), a second read in
   * parallel. A caller passes `listsNameGroups` of the channels it decides,
   * so a channel no list of which names a group costs nothing more; without
   * them a `group:` entry admits nobody but `*` (fails closed).
   */
  async getChannelAccessHolder(
    chapterId: string,
    member: Pick<Member, 'user_id' | 'role_ids'> | null | undefined,
    withGroups = false,
  ): Promise<ChannelAccessHolder> {
    if (!member) return EMPTY_ACCESS_HOLDER;
    const roleIds = member.role_ids ?? [];
    const [roles, groupIds] = await Promise.all([
      roleIds.length > 0
        ? this.roleRepo.findByIds([...roleIds], chapterId)
        : Promise.resolve([]),
      withGroups
        ? this.groupRepo.findGroupIdsForUser(chapterId, member.user_id)
        : Promise.resolve([]),
    ]);
    if (roles.length === 0 && groupIds.length === 0) {
      return accessHolderFromRoles([], [], member.user_id);
    }
    return accessHolderFromRoles(
      roles.filter((role) => role.chapter_id === chapterId),
      groupIds,
      member.user_id,
    );
  }

  /**
   * The `users.id` of every member of `chapterId` whose effective permissions
   * satisfy **all** of `permissions` — the wildcard satisfies any list — for
   * addressing a notification to "whoever in this chapter can act on it"
   * (#2257: officers are told when a chat message is reported).
   *
   * All-of, matching `@RequirePermissions`, so a caller can pass a route's full
   * requirement and get exactly the members that route would admit. The report
   * queue needs `members:view` **and** `channels:manage`, and notifying a member
   * who holds only the second would send them to a queue that 403s.
   *
   * **Three reads, not one per member**, through
   * {@link getChapterMemberAccess}, which owns the chapter-wide resolve and its
   * re-scoping; walking the roster through `getEffectivePermissions` would be
   * ~2N queries on a request path.
   */
  async findUserIdsWithPermissions(
    chapterId: string,
    permissions: readonly string[],
  ): Promise<string[]> {
    return this.findUserIdsWithAnyPermissions(chapterId, [permissions]);
  }

  /**
   * Like {@link findUserIdsWithPermissions}, for an audience that more than one
   * route's requirement admits: the members who satisfy **all** of **any one**
   * of `requirements` (an OR of ANDs), from one chapter-wide resolve rather
   * than one per requirement. The member-joined push (#3656) goes to whoever
   * can open the roster and either invite or give the new member a role.
   * An empty `requirements` list admits nobody.
   */
  async findUserIdsWithAnyPermissions(
    chapterId: string,
    requirements: readonly (readonly string[])[],
  ): Promise<string[]> {
    if (requirements.length === 0) return [];
    const access = await this.getChapterMemberAccess(chapterId);
    return access
      .filter(
        ({ permissions: granted }) =>
          granted.has(WILDCARD) ||
          requirements.some((permissions) =>
            permissions.every((permission) => granted.has(permission)),
          ),
      )
      .map(({ user_id }) => user_id);
  }

  /**
   * Every member of `chapterId` with their flattened effective permissions and
   * the rank of their highest role, from two reads (roster and roles, plus the
   * tiers with `withTiers` and the groups with `withGroups`) rather than ~2N. The one place a chapter-wide permission resolve is
   * built, so {@link findUserIdsWithPermissions} and the channel member list
   * (`ChannelAccessService.listChannelMembers`) cannot disagree about who holds
   * what.
   *
   * `top_role` is the member's highest-ranked live role in this chapter by
   * the shared rank (`@repo/validation` `compareRolesByRank`: tier first,
   * then the role's order in its tier), so a Discord-imported role outside
   * the tiers at `display_order` 0 never outranks the President. The tiers
   * are read only with `withTiers` (the channel member list, the one caller
   * that shows ranks); without it every role counts as outside the tiers,
   * `top_role_rank` is the top role's `display_order` and `top_tier` is null.
   *
   * **Re-scoped to the chapter twice over.** Both reads filter on
   * `chapter_id`, and the role maps below additionally drop any row whose
   * `chapter_id` is not this one: a member's `role_ids` array is not
   * foreign-keyed, so a stale or cross-chapter id in it must contribute
   * nothing, exactly as the per-member resolver's `findByIds(ids, chapterId)`
   * guarantees. A user with two membership rows (the read is not keyed on
   * user) gets one entry with both rows' roles unioned.
   *
   * `withGroups` also reads who is in each group (#4076), so `channel_access`
   * carries `group:` entries: the push audience and the channel member list
   * pass it for a channel whose lists name a group (`listsNameGroups`).
   *
   * `roster` is the chapter's `members` rows (or a `chapter_id`, `user_id`,
   * `role_ids` projection of them, such as `ChatMentionService`'s identities)
   * when the caller already reads them for something else in the same request
   * (Activity's progress counts, #4908), so the roster is read once; the
   * resolve itself stays here.
   */
  async getChapterMemberAccess(
    chapterId: string,
    withGroups = false,
    roster?: () => Promise<
      readonly Pick<Member, 'chapter_id' | 'user_id' | 'role_ids'>[]
    >,
    withTiers = false,
  ): Promise<ChapterMemberAccess[]> {
    const [members, roles, tiers, memberships] = await Promise.all([
      roster ? roster() : this.memberRepo.findByChapter(chapterId),
      this.roleRepo.findByChapter(chapterId),
      // Only the channel member list shows ranks and tiers, so only it pays
      // for the read, and a failed read costs it its tier groups (every
      // reader then ranks by role order in one list), never anyone's access.
      withTiers
        ? this.tierRepo.findByChapter(chapterId).catch((error: unknown) => {
            logThrowable(
              this.logger,
              'warn',
              `Role tiers unavailable for chapter ${chapterId}`,
              error,
            );
            return [] as RoleTier[];
          })
        : Promise.resolve([] as RoleTier[]),
      withGroups
        ? this.groupRepo.findMemberships(chapterId)
        : Promise.resolve([]),
    ]);
    const groupsOf = new Map<string, string[]>();
    for (const { user_id, group_id, kind } of memberships) {
      // A class year opens no channel, as `findGroupIdsForUser` and
      // `can_read_chat_channel` read it.
      if (!groupKindOpensChannels(kind)) continue;
      const list = groupsOf.get(user_id);
      if (list) list.push(group_id);
      else groupsOf.set(user_id, [group_id]);
    }

    const chapterRoles = roles.filter((role) => role.chapter_id === chapterId);
    const roleById = new Map(
      chapterRoles.map((role) => [role.id.toLowerCase(), role] as const),
    );
    const positions = tierPositionsOf(tiers);
    const tierById = new Map(tiers.map((tier) => [tier.id, tier] as const));
    // Ranks are only read by the channel member list (`withTiers`).
    const rankOf = withTiers
      ? new Map(
          sortRolesByRank(chapterRoles, positions).map(
            (role, index) => [role.id, index] as const,
          ),
        )
      : null;
    // The President's role outranks every tier wherever it sits, so its
    // holder files under the chapter's top tier, President first.
    let firstTier: RoleTier | null = null;
    for (const tier of tiers) {
      if (!firstTier || tier.position < firstTier.position) firstTier = tier;
    }

    const held = new Map<string, string[]>();
    for (const member of members) {
      if (member.chapter_id !== chapterId) continue;
      const roleIds = held.get(member.user_id) ?? [];
      roleIds.push(...(member.role_ids ?? []));
      held.set(member.user_id, roleIds);
    }

    return [...held].map(([userId, roleIds]) => {
      // `role_ids` is not foreign-keyed and may hold an uppercase id; the
      // per-member read (`findByIds`, a uuid `in`) and `can_read_chat_channel`
      // match it case-insensitively, so this does too, or the push audience
      // would drift from the read audience.
      const liveRoles = [
        ...new Set(
          roleIds
            .map((id) => roleById.get(id.toLowerCase()))
            .filter((role): role is Role => role !== undefined),
        ),
      ];
      const top = highestRankedRole(liveRoles, positions);
      let topTier: RoleTier | null =
        top && top.permissions.includes(WILDCARD) ? firstTier : null;
      for (const role of liveRoles) {
        const tier = role.tier_id ? tierById.get(role.tier_id) : undefined;
        if (tier && (!topTier || tier.position < topTier.position)) {
          topTier = tier;
        }
      }
      return {
        user_id: userId,
        permissions: flattenPermissionSets(
          liveRoles.map((role) => role.permissions),
        ),
        role_ids: [...new Set(roleIds)],
        top_role_rank: top
          ? rankOf
            ? (rankOf.get(top.id) ?? null)
            : top.display_order
          : null,
        top_role: top
          ? {
              id: top.id,
              name: top.name,
              title: officeTitle(
                liveRoles,
                liveRoles.map((role) => role.id),
                positions,
              ),
              ...(isEveryoneRole(top) ? { everyone: true } : {}),
            }
          : null,
        top_tier: topTier
          ? {
              id: topTier.id,
              name: topTier.name,
              position: topTier.position,
            }
          : null,
        channel_access: accessHolderFromRoles(
          liveRoles,
          groupsOf.get(userId) ?? [],
          userId,
        ),
      };
    });
  }

  /**
   * Flatten a member's role permissions into one set. The lookup resolves
   * within `chapterId`, so stale or cross-chapter ids contribute nothing.
   * The flatten policy itself lives in `flattenPermissionSets`, shared with
   * `PermissionsGuard` so the two can never drift.
   */
  private async resolvePermissionSet(
    chapterId: string,
    member: Member | null,
  ): Promise<Set<string>> {
    const roleIds = member?.role_ids ?? [];
    if (!roleIds.length) return new Set();

    const roles = await this.roleRepo.findByIds(roleIds, chapterId);
    return flattenPermissionSets(roles.map((r) => r.permissions));
  }
}

/**
 * The audited difference between a role before and after an update, compared
 * on the saved row rather than the request so it records what persisted.
 * Permissions compare as sets: reordering the array is not a change.
 */
function diffRole(before: Role, after: Role): RoleUpdateDiff {
  const diff: RoleUpdateDiff = {};
  for (const field of [
    'name',
    'color',
    'display_order',
    'mentionable',
    'tier_id',
    'self_assignable',
    ...INCLUSION_FIELDS,
  ] as const) {
    if (before[field] !== after[field]) {
      diff[field] = { from: before[field], to: after[field] };
    }
  }
  // Overrides as a whole map: a role has a handful, and seeing both sides is
  // what tells a reader an override was cleared rather than switched off.
  if (
    canonicalOverrides(before.permission_overrides) !==
    canonicalOverrides(after.permission_overrides)
  ) {
    diff.permission_overrides = {
      from: before.permission_overrides ?? {},
      to: after.permission_overrides ?? {},
    };
  }
  const was = new Set(before.permissions ?? []);
  const now = new Set(after.permissions ?? []);
  const added = [...now].filter((permission) => !was.has(permission)).sort();
  const removed = [...was].filter((permission) => !now.has(permission)).sort();
  if (added.length > 0 || removed.length > 0) {
    diff.permissions = { added, removed };
  }
  return diff;
}

/** Overrides as a stable string, for comparing two maps. */
function canonicalOverrides(
  overrides: Readonly<Record<string, boolean>> | null | undefined,
): string {
  return JSON.stringify(
    Object.entries(overrides ?? {}).sort(([a], [b]) => a.localeCompare(b)),
  );
}

/**
 * A role's overrides with a patch applied: `true` and `false` set the
 * override, `null` clears it, and a key not in the patch is kept.
 */
function mergeOverrides(
  current: Readonly<Record<string, boolean>>,
  patch: Readonly<Record<string, boolean | null>>,
): Record<string, boolean> {
  const merged: Record<string, boolean> = { ...current };
  for (const [permission, on] of Object.entries(patch)) {
    if (on === null) delete merged[permission];
    else merged[permission] = on;
  }
  return merged;
}

/**
 * Refuses a role or tier name that reads as `@everyone` (#4191) or `@here`
 * (2026-11-12), or opens on `@Frapp` (#4858): a second role folding to
 * `@everyone` would make every `@everyone` ambiguous, which reaches nobody,
 * `@here` is the members online, never a role, and `@Frapp` followed by
 * anything always asks the assistant, so such a role could never be pinged.
 */
export function assertNotReservedMentionName(name: string | undefined): void {
  const reason = name === undefined ? null : reservedRoleNameReason(name);
  if (reason !== null) {
    throw new ConflictError({
      code: 'role.everyone_name',
      message: `${reason} Pick another name.`,
    });
  }
}

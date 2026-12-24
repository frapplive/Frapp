import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  TASK_AUDIENCE_COPY,
  TASK_FOLLOWER_COPY,
  TASK_PEOPLE_MAX,
  parseTaskFollower,
  roleIncludes,
  taskFollowerEntry,
  type LeftOutReason,
  type TaskFollowerKind,
  type TaskWhoChapter,
} from '@repo/validation';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { CHAPTER_GROUP_REPOSITORY } from '#domain/repositories/chapter-group.repository.interface';
import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import {
  SystemPermissions,
  SystemRoleKeys,
} from '#domain/constants/permissions';
import {
  groupKindOpensChannels,
  type ChapterGroup,
} from '#domain/entities/chapter-group.entity';
import type { Role, RoleTier } from '#domain/entities/role.entity';
import type { Task } from '#domain/entities/task.entity';
import { RoleInclusions } from '#domain/utils/role-inclusions';
import { mayReadTask } from '#domain/utils/task-read';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { RbacService } from './rbac.service';
import { InvalidInputError } from '#domain/errors/domain-error';

/**
 * Who a task goes to, or who may claim one up for grabs (Paul, 2026-11-18):
 * the chapter, a role's holders, a chapter group's members (a pledge
 * class's, a class year's or a major's; manual groups are gone, #6290), everyone holding a role in a
 * tier (#5473), or people picked one by one.
 *
 * The chapter leaves out whoever its Tasks switches do, and may add some of
 * them back (`alsoRoleIds`, `alsoNoBaseRole`; #8816). `skipsRoleIds` are roles
 * whose holders never get it, whatever names them: Alumni, on a posting made
 * before the switches.
 */
export type TaskAudienceTarget = (
  | TaskWhoChapter
  | { kind: 'role'; id: string }
  | { kind: 'group'; id: string }
  | { kind: 'tier'; id: string }
  | { kind: 'people'; userIds: string[] }
) & { skipsRoleIds?: readonly string[] };

/** A target as checked for a new task: who it reaches now, and its name. */
export interface ResolvedTaskAudience {
  /** The chapter's Everyone role reads as the chapter itself. */
  kind: TaskAudienceTarget['kind'];
  /** The role, group or tier, for `role`, `group` and `tier`. */
  targetId: string | null;
  /** Its name now, kept on the row for once it's deleted. */
  targetName: string | null;
  /** The members it reaches, each once. */
  userIds: string[];
  /** Whom a task for the chapter adds, of those the switches leave out. */
  alsoRoleIds: string[];
  alsoNoBaseRole: boolean;
}

/**
 * One chapter's members read once, for checking several targets in a row:
 * the board's list of postings, or a claim. Roles and groups are read when a
 * target first needs them, a group's members once per group.
 */
export class TaskAudienceReader {
  private roles: Promise<Role[]> | null = null;
  private groups: Promise<ChapterGroup[]> | null = null;
  private tiers: Promise<RoleTier[]> | null = null;
  private readonly groupMembers = new Map<string, Promise<string[]>>();
  /** Why the Tasks switches leave each member out, for those they do. */
  private readonly leftOut: ReadonlyMap<string, LeftOutReason>;

  constructor(
    private readonly chapterId: string,
    /** Every member's roles, by user id. */
    private readonly roleIdsByUser: ReadonlyMap<string, readonly string[]>,
    inclusions: RoleInclusions,
    private readonly repos: {
      roleRepo: IRoleRepository;
      groupRepo: IChapterGroupRepository;
      tierRepo: IRoleTierRepository;
    },
  ) {
    const leftOut = new Map<string, LeftOutReason>();
    for (const [userId, roleIds] of roleIdsByUser) {
      const reason = inclusions.leftOutOf('tasks', roleIds);
      if (reason) leftOut.set(userId, reason);
    }
    this.leftOut = leftOut;
  }

  /** Whether `userId` is a member, who may be handed any task by name. */
  isMember(userId: string): boolean {
    return this.roleIdsByUser.has(userId);
  }

  /** Whether a task for everyone, adding nobody, reaches `userId`. */
  includes(userId: string): boolean {
    return this.isMember(userId) && !this.leftOut.has(userId);
  }

  /** Whether `userId` holds a role whose Tasks switch is off. */
  heldOut(userId: string): boolean {
    return this.leftOut.get(userId)?.kind === 'role';
  }

  /** Who a task for the chapter reaches, with whom it adds. */
  private everyone(target: Omit<TaskWhoChapter, 'kind'> = {}): string[] {
    return [...this.roleIdsByUser.keys()].filter((userId) => {
      const reason = this.leftOut.get(userId);
      if (!reason) return true;
      return (
        (reason.kind === 'no_base_role' && target.alsoNoBaseRole === true) ||
        this.holds(userId, target.alsoRoleIds ?? [])
      );
    });
  }

  private holds(userId: string, roleIds: Iterable<string>): boolean {
    const wanted = new Set([...roleIds].map((id) => id.toLowerCase()));
    return (this.roleIdsByUser.get(userId) ?? []).some((id) =>
      wanted.has(id.toLowerCase()),
    );
  }

  /** `userIds` who are members and hold none of `roleIds`, each once. */
  private without(
    userIds: readonly string[],
    roleIds: readonly string[] | undefined,
  ): string[] {
    return [...new Set(userIds)].filter(
      (userId) =>
        this.isMember(userId) && !(roleIds && this.holds(userId, roleIds)),
    );
  }

  private tier(id: string): Promise<RoleTier | undefined> {
    this.tiers ??= this.repos.tierRepo.findByChapter(this.chapterId);
    return this.tiers.then((tiers) => tiers.find((tier) => tier.id === id));
  }

  /**
   * Who holds a role in a tier now, less whoever holds a role whose Tasks
   * switch is off. A tier holding the chapter's Everyone role reaches the
   * chapter.
   */
  private async holdersOfTier(tierId: string): Promise<string[]> {
    this.roles ??= this.repos.roleRepo.findByChapter(this.chapterId);
    const roles = (await this.roles).filter((role) => role.tier_id === tierId);
    if (roles.some((role) => role.system_key === SystemRoleKeys.EVERYONE)) {
      return this.everyone();
    }
    const roleIds = roles.map((role) => role.id);
    return [...this.roleIdsByUser.keys()].filter(
      (userId) => !this.heldOut(userId) && this.holds(userId, roleIds),
    );
  }

  private role(id: string): Promise<Role | undefined> {
    this.roles ??= this.repos.roleRepo.findByChapter(this.chapterId);
    return this.roles.then((roles) => roles.find((role) => role.id === id));
  }

  private group(id: string): Promise<ChapterGroup | undefined> {
    this.groups ??= this.repos.groupRepo.findByChapter(this.chapterId);
    return this.groups.then((groups) =>
      groups.find((group) => group.id === id),
    );
  }

  private membersOfGroup(id: string): Promise<string[]> {
    let members = this.groupMembers.get(id);
    if (!members) {
      members = this.repos.groupRepo.findMemberIds(this.chapterId, id);
      this.groupMembers.set(id, members);
    }
    return members;
  }

  private holdersOf(roleId: string): string[] {
    return [...this.roleIdsByUser.keys()].filter((userId) =>
      this.holds(userId, [roleId]),
    );
  }

  /** The current name of a role, group or tier of the chapter, or null once gone. */
  async nameOf(
    kind: 'role' | 'group' | 'tier',
    id: string,
  ): Promise<string | null> {
    const found =
      kind === 'role'
        ? await this.role(id)
        : kind === 'group'
          ? await this.group(id)
          : await this.tier(id);
    return found?.name ?? null;
  }

  /**
   * Who a target reaches now, never throwing: a role or group since deleted
   * reaches nobody, and listed people who left drop out. A role or a person
   * named is reached whatever the switches say; the chapter, a group and a
   * tier leave out whoever holds a role with Tasks off (#8816). The chapter's
   * Everyone role reaches the chapter.
   */
  async eligible(target: TaskAudienceTarget): Promise<string[]> {
    return this.without(await this.reached(target), target.skipsRoleIds);
  }

  private async reached(target: TaskAudienceTarget): Promise<string[]> {
    switch (target.kind) {
      case 'chapter':
        return this.everyone(target);
      case 'role': {
        const role = await this.role(target.id);
        if (!role) return [];
        return role.system_key === SystemRoleKeys.EVERYONE
          ? this.everyone()
          : this.holdersOf(role.id);
      }
      case 'group': {
        if (!(await this.group(target.id))) return [];
        const ids = await this.membersOfGroup(target.id);
        return ids.filter((id) => !this.heldOut(id));
      }
      case 'tier':
        return (await this.tier(target.id))
          ? this.holdersOfTier(target.id)
          : [];
      case 'people':
        return target.userIds;
    }
  }

  /**
   * A target for a new task, checked: the role or group must be the
   * chapter's, as must every role added to the chapter, every listed person
   * a member, and the target must reach someone. 400 otherwise.
   */
  async resolve(target: TaskAudienceTarget): Promise<ResolvedTaskAudience> {
    switch (target.kind) {
      case 'chapter': {
        const alsoRoleIds = [...new Set(target.alsoRoleIds ?? [])];
        for (const id of alsoRoleIds) {
          if (!(await this.role(id))) {
            throw new InvalidInputError("That role isn't in this chapter");
          }
        }
        return this.reaching(
          { kind: 'chapter', targetId: null, targetName: null },
          this.everyone(target),
          TASK_AUDIENCE_COPY.nobodyInChapter,
          { alsoRoleIds, alsoNoBaseRole: target.alsoNoBaseRole === true },
        );
      }
      case 'role': {
        const role = await this.role(target.id);
        if (!role) {
          throw new InvalidInputError("That role isn't in this chapter");
        }
        if (role.system_key === SystemRoleKeys.EVERYONE) {
          return this.resolve({ kind: 'chapter' });
        }
        return this.reaching(
          { kind: 'role', targetId: role.id, targetName: role.name },
          this.holdersOf(role.id),
          TASK_AUDIENCE_COPY.nobodyInRole,
        );
      }
      case 'group': {
        const group = await this.group(target.id);
        if (!group) {
          throw new InvalidInputError(
            "That class, class year or major isn't in this chapter",
          );
        }
        return this.reaching(
          { kind: 'group', targetId: group.id, targetName: group.name },
          await this.eligible(target),
          TASK_AUDIENCE_COPY.nobodyInGroup,
        );
      }
      case 'tier': {
        const tier = await this.tier(target.id);
        if (!tier) {
          throw new InvalidInputError("That tier isn't in this chapter");
        }
        return this.reaching(
          { kind: 'tier', targetId: tier.id, targetName: tier.name },
          await this.holdersOfTier(tier.id),
          TASK_AUDIENCE_COPY.nobodyInTier,
        );
      }
      case 'people': {
        const userIds = [...new Set(target.userIds)];
        if (userIds.length > TASK_PEOPLE_MAX) {
          throw new InvalidInputError(`Pick up to ${TASK_PEOPLE_MAX} people`);
        }
        this.assertMembers(userIds);
        return this.reaching(
          { kind: 'people', targetId: null, targetName: null },
          userIds,
          'Pick who this task is for',
        );
      }
    }
  }

  /**
   * Every listed person is a member; a 400 otherwise. The rule a list of
   * people is held to wherever one is picked: a new task's, and people added
   * to a group task (#5905).
   */
  assertMembers(userIds: readonly string[]): void {
    if (userIds.some((id) => !this.isMember(id))) {
      throw new InvalidInputError(
        'Everyone you pick must be a member of the chapter',
      );
    }
  }

  private reaching(
    found: Pick<ResolvedTaskAudience, 'kind' | 'targetId' | 'targetName'>,
    userIds: string[],
    nobody: string,
    also: Pick<ResolvedTaskAudience, 'alsoRoleIds' | 'alsoNoBaseRole'> = {
      alsoRoleIds: [],
      alsoNoBaseRole: false,
    },
  ): ResolvedTaskAudience {
    if (userIds.length === 0) throw new InvalidInputError(nobody);
    return { ...found, ...also, userIds };
  }
}

/**
 * The live name of the tier, role or group a task follows (#5473), from
 * names read by id, or null when none follows or it was deleted.
 */
export function followerNameIn(
  entry: string | null | undefined,
  names: ReadonlyMap<string, string>,
): string | null {
  const parsed = parseTaskFollower(entry);
  return parsed ? (names.get(parsed.id) ?? null) : null;
}

/**
 * Reads who a task's audience reaches (Paul, 2026-11-18): the members a
 * group task copies to, and who may claim a task up for grabs. Who is left
 * out is the roles' Tasks switches' (`spec/behavior/rbac.md` § Included in).
 * Tasks grant no permission, so there is no rank rule: any `tasks:manage`
 * holder may give one to any role or group.
 */
@Injectable()
export class TaskAudienceService {
  private readonly logger = new Logger(TaskAudienceService.name);

  constructor(
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(CHAPTER_GROUP_REPOSITORY)
    private readonly groupRepo: IChapterGroupRepository,
    @Inject(ROLE_TIER_REPOSITORY)
    private readonly tierRepo: IRoleTierRepository,
    private readonly rbac: RbacService,
  ) {}

  /** A reader over the chapter's members as they stand now. */
  async reader(chapterId: string): Promise<TaskAudienceReader> {
    const [members, inclusions] = await Promise.all([
      this.memberRepo.findByChapter(chapterId),
      this.rbac.inclusions(chapterId),
    ]);
    const roleIdsByUser = new Map(
      members.map((member) => [member.user_id, member.role_ids ?? []]),
    );
    return new TaskAudienceReader(chapterId, roleIdsByUser, inclusions, {
      roleRepo: this.roleRepo,
      groupRepo: this.groupRepo,
      tierRepo: this.tierRepo,
    });
  }

  /**
   * The current names of these roles and groups of the chapter, by id; one
   * since deleted is absent. Read only for the kinds asked about.
   */
  async liveNames(
    chapterId: string,
    ids: { roleIds: string[]; groupIds: string[]; tierIds?: string[] },
  ): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    const tierIds = ids.tierIds ?? [];
    const [roles, groups, tiers] = await Promise.all([
      ids.roleIds.length > 0
        ? this.roleRepo.findByIds(ids.roleIds, chapterId)
        : [],
      ids.groupIds.length > 0 ? this.groupRepo.findByChapter(chapterId) : [],
      tierIds.length > 0 ? this.tierRepo.findByChapter(chapterId) : [],
    ]);
    for (const role of roles) names.set(role.id, role.name);
    const wanted = new Set([...ids.groupIds, ...tierIds]);
    for (const row of [...groups, ...tiers]) {
      if (wanted.has(row.id)) names.set(row.id, row.name);
    }
    return names;
  }

  /**
   * The follower entries a member is in now (#5473): `role:` for each role
   * they hold, `tier:` for its tier, `group:` for each group they are in that
   * can open a channel, as {@link RbacService.getChannelAccessHolder} reads
   * them for chat, so "who follows" and "who sees a channel" can't drift.
   * None for a non-member, or for a holder of a role with Tasks off.
   */
  async followEntriesOf(chapterId: string, userId: string): Promise<string[]> {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!member) return [];
    const [holder, inclusions] = await Promise.all([
      this.rbac.getChannelAccessHolder(chapterId, member, true),
      this.rbac.inclusions(chapterId),
    ]);
    if (inclusions.leftOutOf('tasks', member.role_ids)?.kind === 'role') {
      return [];
    }
    return [...holder.entries];
  }

  /**
   * The members of the tier, role or group a task names in `followed_by`
   * (#5473), read now; nobody for one since deleted or an entry that doesn't
   * parse. Worked out as {@link followEntriesOf} grants entries (the roles in
   * each member's `role_ids`, their tiers, the groups that open a channel;
   * nobody holding a role with Tasks off), so whoever hears about a followed
   * task can open it.
   */
  async followerIds(chapterId: string, entry: string): Promise<string[]> {
    const parsed = parseTaskFollower(entry);
    if (!parsed) return [];
    if (parsed.kind === 'group') {
      const group = await this.groupRepo.findById(parsed.id, chapterId);
      if (!group || !groupKindOpensChannels(group.kind)) return [];
      const [reader, ids] = await Promise.all([
        this.reader(chapterId),
        this.groupRepo.findMemberIds(chapterId, parsed.id),
      ]);
      return [...new Set(ids)].filter(
        (id) => reader.isMember(id) && !reader.heldOut(id),
      );
    }
    const [members, roles] = await Promise.all([
      this.memberRepo.findByChapter(chapterId),
      this.roleRepo.findByChapter(chapterId),
    ]);
    const inclusions = new RoleInclusions(roles);
    const roleIds = new Set(
      roles
        .filter((role) =>
          parsed.kind === 'role'
            ? role.id === parsed.id
            : role.tier_id === parsed.id,
        )
        .map((role) => role.id.toLowerCase()),
    );
    const ids = new Set<string>();
    for (const member of members) {
      if (member.chapter_id && member.chapter_id !== chapterId) continue;
      const held = (member.role_ids ?? []).map((id) => id.toLowerCase());
      if (inclusions.leftOutOf('tasks', held)?.kind === 'role') continue;
      if (held.some((id) => roleIds.has(id))) ids.add(member.user_id);
    }
    return [...ids];
  }

  /**
   * A follower for a new or edited task, checked (#5473): an entry naming a
   * tier, role or group of the chapter that `userId` is in, so "From Exec
   * board" is true when an officer sets it. Not the Everyone role (the
   * chapter) or one with Tasks off (nobody), nor a class year or a major,
   * which open no channel either. Returns the entry as stored; 400 otherwise.
   */
  async checkedFollower(
    chapterId: string,
    userId: string,
    entry: string,
  ): Promise<string> {
    const parsed = parseTaskFollower(entry.toLowerCase());
    if (!parsed) {
      throw new InvalidInputError(
        'followed_by is a tier, role or group: "tier:<id>", "role:<id>" or "group:<id>"',
      );
    }
    const stored = taskFollowerEntry(parsed.kind, parsed.id);
    const exists = await this.followerExists(chapterId, parsed.kind, parsed.id);
    if (!exists) {
      // Gone, another chapter's, or one that means the whole chapter (the
      // Everyone role, its tier) or opens nothing (a class year, a major).
      throw new InvalidInputError(
        `That ${parsed.kind === 'group' ? 'class, class year or major' : parsed.kind} can't be what a task is from. Pick one of this chapter's tiers, roles or classes.`,
      );
    }
    if (!(await this.followEntriesOf(chapterId, userId)).includes(stored)) {
      throw new InvalidInputError(TASK_FOLLOWER_COPY.notIn);
    }
    return stored;
  }

  private async followerExists(
    chapterId: string,
    kind: TaskFollowerKind,
    id: string,
  ): Promise<boolean> {
    switch (kind) {
      case 'role': {
        const [role] = await this.roleRepo.findByIds([id], chapterId);
        return (
          !!role &&
          role.chapter_id === chapterId &&
          role.system_key !== SystemRoleKeys.EVERYONE &&
          roleIncludes(role, 'tasks')
        );
      }
      case 'group': {
        const group = await this.groupRepo.findById(id, chapterId);
        return !!group && groupKindOpensChannels(group.kind);
      }
      case 'tier': {
        // Not the tier holding the Everyone role: that would be the
        // chapter, as the Everyone role is.
        const [tiers, roles] = await Promise.all([
          this.tierRepo.findByChapter(chapterId),
          this.roleRepo.findByChapter(chapterId),
        ]);
        return (
          tiers.some((tier) => tier.id === id) &&
          !roles.some(
            (role) =>
              role.tier_id === id &&
              role.system_key === SystemRoleKeys.EVERYONE,
          )
        );
      }
    }
  }

  /**
   * Which of `userIds` can confirm tasks (`tasks:manage`): a follower who can
   * gets the review push, the rest the informational one (#5473).
   */
  async canConfirm(
    chapterId: string,
    userIds: readonly string[],
  ): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const managers = await this.rbac.findUserIdsWithPermissions(chapterId, [
      SystemPermissions.TASKS_MANAGE,
    ]);
    const wanted = new Set(userIds);
    return new Set(managers.filter((id) => wanted.has(id)));
  }

  /**
   * Whether a member may read a task (#5473): its assignee, a `tasks:manage`
   * holder, or someone in the tier, role or group that follows it, read now.
   */
  async mayRead(
    task: Pick<Task, 'assignee_id' | 'followed_by'>,
    chapterId: string,
    userId: string,
    isAdmin: boolean,
  ): Promise<boolean> {
    return mayReadTask(task, userId, isAdmin, () =>
      this.followEntriesOf(chapterId, userId),
    );
  }

  /**
   * Of `userIds`, the members who can be given a task by name now, in the
   * order given: the rule `create` holds a list of people to, for a caller
   * that builds the list itself and would rather leave someone out than have
   * the whole list refused.
   */
  async membersAmong(chapterId: string, userIds: string[]): Promise<string[]> {
    if (userIds.length === 0) return [];
    const reader = await this.reader(chapterId);
    return userIds.filter((userId) => reader.isMember(userId));
  }

  /**
   * {@link membersAmong} for a set nobody picked one by one, "everyone" on
   * minutes: as a task for everyone does, it leaves out whoever holds a role
   * with Tasks off or no base role (#8816).
   */
  async includedAmong(chapterId: string, userIds: string[]): Promise<string[]> {
    if (userIds.length === 0) return [];
    const reader = await this.reader(chapterId);
    return userIds.filter((userId) => reader.includes(userId));
  }

  /**
   * The live name of each task's following tier, role or group, by entry
   * (#5473); one since deleted is absent. No read when none follows.
   */
  private async followerNames(
    chapterId: string,
    tasks: Task[],
  ): Promise<Map<string, string>> {
    const ids = {
      roleIds: [] as string[],
      groupIds: [] as string[],
      tierIds: [] as string[],
    };
    const entries = new Set<string>();
    for (const task of tasks) {
      const parsed = parseTaskFollower(task.followed_by);
      if (!parsed || entries.has(task.followed_by ?? '')) continue;
      entries.add(task.followed_by ?? '');
      ids[`${parsed.kind}Ids`].push(parsed.id);
    }
    const byEntry = new Map<string, string>();
    if (entries.size === 0) return byEntry;
    const names = await this.liveNames(chapterId, ids);
    for (const entry of entries) {
      const name = followerNameIn(entry, names);
      if (name) byEntry.set(entry, name);
    }
    return byEntry;
  }

  /**
   * The name of the tier, role or group one task is from, as reads carry it,
   * or null. A failed read is reported under `site` and costs only the name,
   * never the write it goes with: the create response (#5654), so a client
   * drawing from it doesn't show a live group as deleted, and the followers'
   * "finished" push.
   */
  async followerNameOf(
    chapterId: string,
    task: Task,
    site: string,
  ): Promise<string | null> {
    if (!task.followed_by) return null;
    try {
      const names = await this.followerNames(chapterId, [task]);
      return names.get(task.followed_by) ?? null;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site,
        message: `could not read who task ${task.id} is from`,
        error,
      });
      return null;
    }
  }

  /**
   * A follower an edit sends (#5473): null clears it, the task's own stays
   * as it is whoever edits, and a new one must name a tier, role or group
   * the editor is in.
   */
  async checkedFollowerEdit(
    task: Task,
    chapterId: string,
    actorId: string,
    followedBy: string | null,
  ): Promise<string | null> {
    if (!followedBy) return null;
    if (followedBy.toLowerCase() === task.followed_by) return task.followed_by;
    if (task.series_id) {
      throw new InvalidInputError(TASK_FOLLOWER_COPY.noRepeat);
    }
    return this.checkedFollower(chapterId, actorId, followedBy);
  }
}

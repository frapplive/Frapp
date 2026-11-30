import {
  ForbiddenException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CHAPTER_GROUP_REPOSITORY } from '#domain/repositories/chapter-group.repository.interface';
import type {
  ChapterGroupChanges,
  IChapterGroupRepository,
} from '#domain/repositories/chapter-group.repository.interface';
import type {
  ChapterGroup,
  ChapterGroupMembership,
} from '#domain/entities/chapter-group.entity';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  ChapterAuditLogService,
  type AuditDiff,
} from './chapter-audit-log.service';
import type { RbacService } from './rbac.service';

/** What an older app hears when it tries to make or change a group. */
export const GROUPS_GONE =
  'Groups are gone. Make a role with no permissions instead, in Chapter settings → Roles, and update the app.';

/**
 * What an officer hears when the pledge class, class year or major they are
 * changing was deleted meanwhile (a class removed, a year or major nobody
 * holds any more): plain words, not {@link GROUPS_GONE}, since their app is
 * up to date.
 */
export const GROUP_NOT_FOUND =
  'That pledge class, class year or major no longer exists.';

/**
 * The channel rule for a pledge class's members: when a channel or category
 * list names the class's group (any of `groupIds`), changing who is in the
 * class needs `channels:manage`, since it changes who can see the channel.
 * `PledgeClassService` keeps it; `refusal` names which kind of set it is.
 */
export async function assertMayChangeGroupAccess(
  groupRepo: Pick<IChapterGroupRepository, 'isNamedOnChannelList'>,
  rbac: Pick<RbacService, 'memberHasAnyPermission'>,
  args: {
    chapterId: string;
    actorUserId: string;
    groupIds: readonly string[];
    refusal: string;
  },
): Promise<void> {
  const { chapterId, actorUserId, groupIds, refusal } = args;
  const named = await Promise.all(
    groupIds.map((id) => groupRepo.isNamedOnChannelList(chapterId, id)),
  );
  if (!named.some(Boolean)) return;
  const may = await rbac.memberHasAnyPermission(chapterId, actorUserId, [
    SystemPermissions.CHANNELS_MANAGE,
  ]);
  if (!may) throw new ForbiddenException(refusal);
}

/** A group with who is in it now. */
export type ChapterGroupView = ChapterGroup & { member_ids: string[] };

/**
 * The groups Frapp keeps from member details (#4076, #5778): one per
 * pledge class, graduation year and major, which the database keeps in step
 * with the members (`20261113040007_chapter_groups.sql`,
 * `20261121173330_major_groups.sql`). Reading needs `members:view` (the
 * controller).
 *
 * Manual groups are gone (Paul, 2026-11-30, #6290): a role with no
 * permissions does the same job. `20261130024358_remove_manual_groups.sql`
 * deletes them, and the repository never reads one.
 */
@Injectable()
export class ChapterGroupService {
  constructor(
    @Inject(CHAPTER_GROUP_REPOSITORY)
    private readonly groupRepo: IChapterGroupRepository,
    private readonly audit: ChapterAuditLogService,
  ) {}

  /**
   * Change a pledge class's, class year's or major's color or ping switch
   * (#6317): the two things that were ever the chapter's to change on one,
   * which lost their screen with the Groups tab (#6290). A name change
   * answers 410 Gone as the other group writes do, so a phone build in a
   * store hears what to do instead; the same name sent back unchanged is not
   * a change. An id that is no such group in this chapter (a pledge class
   * deleted mid-flip; a manual group, which the repository never reads)
   * answers 404 with plain words.
   *
   * Audited as `chapter_group_mention_updated` when the ping switch moved,
   * else `chapter_group_color_updated`, with the group's name and kind
   * (`group_name`, `group_kind`) so Logs names it, as roles record
   * `role_name` (#5817).
   */
  async update(
    id: string,
    chapterId: string,
    actorUserId: string,
    data: { name?: string; color?: string | null; mentionable?: boolean },
  ): Promise<ChapterGroupView> {
    const group = await this.groupRepo.findById(id, chapterId);
    if (!group) throw new NotFoundException(GROUP_NOT_FOUND);
    if (data.name !== undefined && data.name.trim() !== group.name) {
      throw new GoneException(GROUPS_GONE);
    }
    const changes: ChapterGroupChanges = {};
    if (data.color !== undefined && data.color !== group.color) {
      changes.color = data.color;
    }
    if (
      data.mentionable !== undefined &&
      data.mentionable !== group.mentionable
    ) {
      changes.mentionable = data.mentionable;
    }

    let updated = group;
    if (Object.keys(changes).length > 0) {
      const saved = await this.groupRepo.update(id, chapterId, changes);
      if (!saved) throw new NotFoundException(GROUP_NOT_FOUND);
      updated = saved;
      const diff: AuditDiff = {};
      for (const field of Object.keys(
        changes,
      ) as (keyof ChapterGroupChanges)[]) {
        diff[field] = { from: group[field], to: updated[field] };
      }
      await this.audit.record({
        chapterId,
        actorUserId,
        action:
          changes.mentionable !== undefined
            ? 'chapter_group_mention_updated'
            : 'chapter_group_color_updated',
        targetType: 'chapter_group',
        targetId: id,
        diff: { ...diff, group_name: updated.name, group_kind: updated.kind },
      });
    }
    return {
      ...updated,
      member_ids: await this.groupRepo.findMemberIds(chapterId, id),
    };
  }

  /**
   * Pledge classes, class years and majors with their members. A group
   * nobody is in is left out (a class with no members yet, a year everyone
   * left, a major nobody has any more).
   */
  async list(chapterId: string): Promise<ChapterGroupView[]> {
    const [groups, memberships] = await Promise.all([
      this.groupRepo.findByChapter(chapterId),
      this.groupRepo.findMemberships(chapterId),
    ]);
    return withMembers(groups, memberships).filter(
      (group) => group.member_ids.length > 0,
    );
  }
}

/** Each group with the `users.id` of every member in it, sorted. */
export function withMembers(
  groups: readonly ChapterGroup[],
  memberships: readonly ChapterGroupMembership[],
): ChapterGroupView[] {
  const members = new Map<string, Set<string>>();
  for (const { group_id, user_id } of memberships) {
    const set = members.get(group_id) ?? new Set<string>();
    set.add(user_id);
    members.set(group_id, set);
  }
  const order: Record<ChapterGroup['kind'], number> = {
    manual: 0,
    pledge_class: 1,
    class_year: 2,
    major: 3,
  };
  return [...groups]
    .sort(
      (a, b) =>
        order[a.kind] - order[b.kind] ||
        (a.kind === 'class_year'
          ? (a.class_year ?? 0) - (b.class_year ?? 0)
          : a.kind === 'major'
            ? a.name.localeCompare(b.name)
            : a.created_at.localeCompare(b.created_at)),
    )
    .map((group) => ({
      ...group,
      member_ids: [...(members.get(group.id) ?? [])].sort(),
    }));
}

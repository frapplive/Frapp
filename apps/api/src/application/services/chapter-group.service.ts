import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { CHAPTER_GROUP_REPOSITORY } from '#domain/repositories/chapter-group.repository.interface';
import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import type {
  ChapterGroup,
  ChapterGroupMembership,
} from '#domain/entities/chapter-group.entity';
import { SystemPermissions } from '#domain/constants/permissions';
import type { RbacService } from './rbac.service';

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
 * deletes them; until it has run everywhere, one still stored is never
 * served.
 */
@Injectable()
export class ChapterGroupService {
  constructor(
    @Inject(CHAPTER_GROUP_REPOSITORY)
    private readonly groupRepo: IChapterGroupRepository,
  ) {}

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
    return withMembers(
      groups.filter((group) => group.kind !== 'manual'),
      memberships,
    ).filter((group) => group.member_ids.length > 0);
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

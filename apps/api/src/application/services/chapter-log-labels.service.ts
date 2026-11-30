import { Inject, Injectable } from '@nestjs/common';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  ROLE_REPOSITORY,
  type IRoleRepository,
} from '#domain/repositories/role.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import type { ChapterAuditLog } from '#domain/entities/chapter-audit-log.entity';
import type { Member } from '#domain/entities/member.entity';
import type { Role } from '#domain/entities/role.entity';

/** A Logs entry with the name of who or what it was about (#5817). */
export type LabelledChapterAuditLog = ChapterAuditLog & {
  target_label: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidOrNull(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value : null;
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** The `users.id` a row records for the member it is about, if any. */
function recordedUserId(entry: ChapterAuditLog): string | null {
  return uuidOrNull(entry.diff?.user_id);
}

/**
 * The `chapter_members.id` a row is about when it records no `users.id`:
 * a member-targeted row's `target_id`, or the incoming President of a
 * `presidency_transferred` row written before it recorded `user_id`.
 */
function memberIdOf(entry: ChapterAuditLog): string | null {
  if (entry.target_type === 'member') return uuidOrNull(entry.target_id);
  if (entry.action === 'presidency_transferred') {
    const change = entry.diff?.president_member_id;
    if (change && typeof change === 'object' && 'to' in change) {
      return uuidOrNull(change.to);
    }
  }
  return null;
}

function roleIdOf(entry: ChapterAuditLog): string | null {
  return entry.target_type === 'role' ? uuidOrNull(entry.target_id) : null;
}

/**
 * Names the member or role each Logs entry is about (#5817), so a row whose
 * writer recorded only an id still reads "Paul edited **Ethan**'s profile".
 * Resolved at read time, so rows written before the writers recorded names
 * are named too.
 *
 * - A member: the `users.id` the row records (`diff.user_id`), else its
 *   `chapter_members` id resolved against the chapter's members. A member who
 *   has since left resolves to no one, and the row stays unnamed. A row about
 *   its own actor (a self-rename) gets no label: the phrase already says
 *   "their".
 * - A role: its current name, else the name the row recorded
 *   (`diff.role_name`). A deleted role's own row names it from its diff on the
 *   client (`chapterLogSubject`).
 *
 * At most three reads per page, each skipped when no row needs it, and every
 * one scoped to the chapter: the members by chapter, the roles by id within
 * the chapter, the names by the user ids those gave.
 */
@Injectable()
export class ChapterLogLabelService {
  constructor(
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
  ) {}

  async label(
    chapterId: string,
    entries: readonly ChapterAuditLog[],
  ): Promise<LabelledChapterAuditLog[]> {
    const needsMembers = entries.some(
      (e) => recordedUserId(e) === null && memberIdOf(e) !== null,
    );
    const roleIds = [
      ...new Set(entries.map(roleIdOf).filter((id) => id !== null)),
    ];

    const [members, roles] = await Promise.all([
      needsMembers
        ? this.memberRepo.findByChapter(chapterId)
        : Promise.resolve<Member[]>([]),
      roleIds.length > 0
        ? this.roleRepo.findByIds(roleIds, chapterId)
        : Promise.resolve<Role[]>([]),
    ]);
    const userIdByMember = new Map(
      members
        .filter((m) => m.chapter_id === chapterId)
        .map((m) => [m.id.toLowerCase(), m.user_id]),
    );
    const roleNames = new Map(
      roles
        .filter((r) => r.chapter_id === chapterId)
        .map((r) => [r.id.toLowerCase(), textOrNull(r.name)]),
    );

    const subjectUserIds = entries.map((entry) => {
      const memberId = memberIdOf(entry);
      const userId =
        recordedUserId(entry) ??
        (memberId
          ? (userIdByMember.get(memberId.toLowerCase()) ?? null)
          : null);
      // A row about its own actor names no one else.
      return userId && userId !== entry.actor_user_id ? userId : null;
    });
    const userIds = [...new Set(subjectUserIds.filter((id) => id !== null))];
    const users =
      userIds.length > 0
        ? await this.userRepo.findDisplayIdentitiesByIds(userIds)
        : [];
    const userNames = new Map(
      users.map((u) => [u.id.toLowerCase(), textOrNull(u.display_name)]),
    );

    return entries.map((entry, i) => {
      const userId = subjectUserIds[i];
      const roleId = roleIdOf(entry);
      const label = userId
        ? (userNames.get(userId.toLowerCase()) ?? null)
        : roleId
          ? (roleNames.get(roleId.toLowerCase()) ??
            textOrNull(entry.diff?.role_name))
          : null;
      return { ...entry, target_label: label };
    });
  }
}

import { Inject, Injectable } from '@nestjs/common';
import {
  CHAPTER_LOG_SELF_ACTIONS,
  chapterLogSubject,
  chapterLogTargetUserId,
} from '@repo/validation';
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
import type { Role } from '#domain/entities/role.entity';
import { displayNamesById } from './display-names';

/** A Logs entry with the name of who or what it was about (#5817). */
export type LabelledChapterAuditLog = ChapterAuditLog & {
  target_label: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SELF_ACTIONS = new Set(CHAPTER_LOG_SELF_ACTIONS);

function uuidOrNull(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value : null;
}

/**
 * The `chapter_members.id` to resolve for a row that records no `users.id`:
 * a member-targeted row's `target_id`, or the incoming President of a
 * `presidency_transferred` row written before it recorded `user_id`. `null`
 * for a row that records a `user_id`, and for an action a member only takes
 * on themselves, which names no one else.
 */
function memberIdToResolve(entry: ChapterAuditLog): string | null {
  if (typeof entry.diff?.user_id === 'string') return null;
  if (SELF_ACTIONS.has(entry.action)) return null;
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
 * writer recorded only an id still reads "Paul edited the profile of
 * **Ethan**". Resolved at read time, so rows written before the writers
 * recorded names are named too.
 *
 * - A member: the `users.id` the row records (`diff.user_id`, by the rule
 *   `chapterLogTargetUserId` in `@repo/validation` shares with the clients),
 *   else its `chapter_members` id resolved against the chapter's members. A
 *   row that records a `user_id` is named even after that member leaves (a
 *   `member_removed` row always is); an id-only row about a member who has
 *   left resolves to no one. A row about its own actor (a self-rename) gets no
 *   label: the phrase already says "their".
 * - A role: the name the row recorded (`diff.role_name`, or the role record a
 *   create or delete holds: `chapterLogSubject`), so a line keeps the name the
 *   role had then; else, for a row that recorded only its id, its current
 *   name.
 *
 * At most three reads per page, each skipped when no row needs it: the
 * chapter's members (only for id-only member rows), the roles by id within
 * the chapter, and the display names of the user ids those gave. The user
 * ids come from this chapter's own rows and members, so the name read carries
 * no chapter predicate of its own.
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
    const recordedRoleNames = entries.map((entry) =>
      entry.target_type === 'role' ? chapterLogSubject(entry.diff ?? {}) : null,
    );
    const roleIds = [
      ...new Set(
        entries
          .filter((_, i) => recordedRoleNames[i] === null)
          .map(roleIdOf)
          .filter((id) => id !== null),
      ),
    ];

    const [people, roles] = await Promise.all([
      this.subjectUserIds(chapterId, entries).then(async (userIds) => ({
        userIds,
        names: await displayNamesById(
          this.userRepo,
          userIds.filter((id) => id !== null),
        ),
      })),
      roleIds.length > 0
        ? this.roleRepo.findByIds(roleIds, chapterId)
        : Promise.resolve<Role[]>([]),
    ]);
    const currentRoleNames = new Map(
      roles
        .filter((r) => r.chapter_id === chapterId)
        .map((r) => [r.id.toLowerCase(), r.name.trim() || null]),
    );

    return entries.map((entry, i) => {
      const userId = people.userIds[i];
      const roleId = roleIdOf(entry);
      const label = userId
        ? people.names.get(userId)?.trim() || null
        : (recordedRoleNames[i] ??
          (roleId
            ? (currentRoleNames.get(roleId.toLowerCase()) ?? null)
            : null));
      return { ...entry, target_label: label };
    });
  }

  /** Per entry, the `users.id` it is about other than its actor, or `null`. */
  private async subjectUserIds(
    chapterId: string,
    entries: readonly ChapterAuditLog[],
  ): Promise<(string | null)[]> {
    const memberIds = entries.map(memberIdToResolve);
    const userIdByMember = memberIds.some((id) => id !== null)
      ? new Map(
          (await this.memberRepo.findByChapter(chapterId))
            .filter((m) => m.chapter_id === chapterId)
            .map((m) => [m.id.toLowerCase(), m.user_id]),
        )
      : new Map<string, string>();
    return entries.map((entry, i) => {
      const recorded = chapterLogTargetUserId(entry);
      if (recorded) return recorded;
      const memberId = memberIds[i];
      const userId = memberId
        ? userIdByMember.get(memberId.toLowerCase())
        : undefined;
      // A row about its own actor names no one else.
      return userId && userId !== entry.actor_user_id ? userId : null;
    });
  }
}

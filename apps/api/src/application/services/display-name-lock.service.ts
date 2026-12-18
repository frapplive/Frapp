import { Inject, Injectable } from '@nestjs/common';
import { can, needsName } from '@repo/validation';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import { RbacService } from './rbac.service';
import { ChapterAuditLogService } from './chapter-audit-log.service';

/**
 * Whether a member may change their own name, and the record of each change
 * (#5801, #8209; `spec/behavior/members.md` § Profiles).
 *
 * Setup's Your room asks every member for a real first and last name and
 * stamps `users.name_confirmed_at` when they confirm it. From then on the
 * name is locked (Paul's pick 2026-12-17: "Officers only, every chapter"):
 * an officer holding `roles:manage` corrects it
 * (`PATCH /v1/members/{id}/profile`), and an officer may still change their
 * own. A member of two or more chapters is never locked: the officer
 * correction refuses them, since one chapter's officer must not rename
 * someone in another, so the lock would leave a name nobody can fix. That
 * one rule replaced the per-chapter `members_can_change_name` switch and
 * its 24-hour welcome window.
 */
@Injectable()
export class DisplayNameLockService {
  constructor(
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    private readonly rbacService: RbacService,
    private readonly auditLog: ChapterAuditLogService,
  ) {}

  async isLocked(user: {
    id: string;
    name_confirmed_at?: string | null;
  }): Promise<boolean> {
    if (!user.name_confirmed_at) return false;
    const memberships = await this.memberRepo.findByUser(user.id);
    if (memberships.length !== 1) return false;
    const [member] = memberships;
    const permissions = await this.rbacService.getEffectivePermissions(
      member.chapter_id,
      user.id,
    );
    return !can('roles:manage', permissions);
  }

  /**
   * Write `member_renamed` to the audit log of each of the member's chapters,
   * which `#chapter-audit` mirrors as "changed their name · Ethan Smith to
   * Paul". A first name replacing the sign-in stand-in (`needsName`: blank,
   * `Member`, or the email's local part) is the welcome screen naming a new
   * member, not a rename, and isn't written. Called before the name is
   * saved, so a failed write refuses the rename rather than leaving it
   * unrecorded.
   */
  async recordRename(
    user: { id: string; email?: string | null },
    from: string,
    to: string,
  ): Promise<void> {
    if (needsName(from, user.email ?? null)) return;
    const memberships = await this.memberRepo.findByUser(user.id);
    for (const member of memberships) {
      await this.auditLog.record({
        chapterId: member.chapter_id,
        actorUserId: user.id,
        action: 'member_renamed',
        targetType: 'member',
        targetId: member.id,
        diff: { display_name: { from, to } },
      });
    }
  }
}

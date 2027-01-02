import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  SCHOOL_CODE_MAX_ATTEMPTS,
  can,
  isEveryoneRole,
  permissionsNotGivable,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type { RoleEmail } from '#domain/entities/role-email.entity';
import type { Role } from '#domain/entities/role.entity';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import {
  CHAPTER_DRIVE_REPOSITORY,
  type IChapterDriveRepository,
} from '#domain/repositories/chapter-drive.repository.interface';
import {
  CHAPTER_DRIVE_ACCESS_REPOSITORY,
  type IChapterDriveAccessRepository,
} from '#domain/repositories/chapter-drive-access.repository.interface';
import {
  ROLE_EMAIL_REPOSITORY,
  type IRoleEmailRepository,
} from '#domain/repositories/role-email.repository.interface';
import {
  ROLE_REPOSITORY,
  type IRoleRepository,
} from '#domain/repositories/role.repository.interface';
import { mailboxOf } from '#domain/utils/drive-access';
import { flattenPermissionSets } from '#domain/utils/permissions';
import { canReach, roleRank } from '#domain/utils/role-rank';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import type { SentSchoolCode } from './affiliation/school.service';
import { ChapterAuditLogService } from './chapter-audit-log.service';
import { EmailCodeService } from './email-code.service';
import { NotificationService } from './notification.service';
import { RANK_REFUSAL, RbacService } from './rbac.service';

/** A role's email, as its page shows it. */
export interface RoleEmailView {
  role_id: string;
  email: string;
  /** Google won't share with the address, most often as it is no account. */
  refused: boolean;
}

export interface RoleEmails {
  /** Whether the chapter has a Google Drive folder for the emails to open. */
  offered: boolean;
  emails: RoleEmailView[];
}

/**
 * The Google account a role keeps when its officer changes (#6598;
 * `spec/behavior/rbac.md` § A role's email). It opens the role's folders in the
 * chapter's Google Drive, beside the officer's own account, and never signs
 * anyone in to Frapp.
 */
@Injectable()
export class RoleEmailService {
  private readonly logger = new Logger(RoleEmailService.name);

  constructor(
    @Inject(ROLE_EMAIL_REPOSITORY)
    private readonly emails: IRoleEmailRepository,
    @Inject(ROLE_REPOSITORY) private readonly roles: IRoleRepository,
    @Inject(CHAPTER_DRIVE_REPOSITORY)
    private readonly connections: IChapterDriveRepository,
    @Inject(CHAPTER_DRIVE_ACCESS_REPOSITORY)
    private readonly access: IChapterDriveAccessRepository,
    private readonly codes: EmailCodeService,
    private readonly rbac: RbacService,
    private readonly audit: ChapterAuditLogService,
    private readonly notifications: NotificationService,
  ) {}

  async list(chapterId: string): Promise<RoleEmails> {
    const [emails, connection, accounts] = await Promise.all([
      this.emails.findByChapter(chapterId),
      this.connections.findLive(chapterId),
      this.access.findAccounts(chapterId),
    ]);
    const refused = new Set(
      accounts.filter((each) => each.refused_at).map((each) => each.email),
    );
    return {
      offered: connection !== null,
      emails: emails.map(({ role_id, email }) => ({
        role_id,
        email,
        refused: refused.has(mailboxOf(email)),
      })),
    };
  }

  /** Sends a code to the address. The role's email doesn't change yet. */
  async sendCode(
    chapterId: string,
    roleId: string,
    userId: string,
    typed: string,
    ip: string | undefined,
  ): Promise<SentSchoolCode> {
    await this.roleToChange(chapterId, roleId, userId, { giving: true });
    if (!(await this.connections.findLive(chapterId))) {
      throw new ConflictError('Connect the chapter’s Google Drive first.');
    }
    const email = this.codes.address(typed);
    return this.codes.send(userId, email, ip, roleId);
  }

  /** Checks the code and keeps its address, in place of the one before. */
  async confirm(
    chapterId: string,
    roleId: string,
    userId: string,
    code: string,
  ): Promise<RoleEmailView> {
    const role = await this.roleToChange(chapterId, roleId, userId, {
      giving: true,
    });
    const before = await this.emails.find(chapterId, roleId);
    const typed = await this.codes.typed(userId, code, roleId);
    const result = await this.emails.confirmCode({
      userId,
      roleId,
      codeId: typed.id,
      codeHash: typed.hash,
      maxAttempts: SCHOOL_CODE_MAX_ATTEMPTS,
      mailbox: mailboxOf(typed.email),
    });
    if (!result.ok || !result.email) throw this.codes.refusal(result.reason);
    await this.log(userId, role, 'role_email_set', before, result.email);
    return { role_id: roleId, email: result.email, refused: false };
  }

  /** Takes the address off the role. Repeating it changes nothing. */
  async remove(
    chapterId: string,
    roleId: string,
    userId: string,
  ): Promise<void> {
    const role = await this.roleToChange(chapterId, roleId, userId);
    const removed = await this.emails.remove(chapterId, roleId);
    if (!removed) return;
    await this.log(userId, role, 'role_email_removed', removed, null);
  }

  /**
   * Tells someone who just got roles that keep an email to change its password,
   * which the last officer knows. Best-effort: the roles are already theirs.
   */
  async tellNewHolder(
    chapterId: string,
    userId: string,
    before: readonly string[],
    after: readonly string[],
  ): Promise<void> {
    const gained = new Set(after.filter((id) => !before.includes(id)));
    if (gained.size === 0) return;
    try {
      const kept = (await this.emails.findByChapter(chapterId)).filter((each) =>
        gained.has(each.role_id),
      );
      if (kept.length === 0) return;
      const roles = await this.roles.findByChapter(chapterId);
      const held = roles.filter((each) => after.includes(each.id));
      // Nobody else can open the role's page: it leads them to their Profile.
      const opensRoles = can(SystemPermissions.ROLES_MANAGE, [
        ...flattenPermissionSets(held.map((each) => each.permissions)),
      ]);
      for (const { role_id, email } of kept) {
        const role = held.find((each) => each.id === role_id);
        if (!role) continue;
        await this.notifications.notifyUser(userId, chapterId, {
          title: `You’re now ${role.name}`,
          body: `Change ${email}’s password`,
          category: 'admin',
          data: {
            target: {
              screen: 'roles',
              ...(opensRoles ? { roleId: role.id } : {}),
            },
          },
        });
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'role-email-new-holder',
        message: `Couldn’t tell a new holder about their role’s email in chapter ${chapterId}`,
        error,
      });
    }
  }

  /**
   * The role, for someone who may change it: whoever may edit the role itself,
   * and so for the President's, only the President. Giving it an address hands
   * that address what the role opens, so it takes holding what the role
   * carries, as giving the role to a member does.
   */
  private async roleToChange(
    chapterId: string,
    roleId: string,
    userId: string,
    { giving = false } = {},
  ): Promise<Role> {
    const { roles, reach, positions } = await this.rbac.getRankContext(
      chapterId,
      userId,
    );
    const role = roles.find((each) => each.id === roleId);
    if (!role) throw new NotFoundError('Role not found');
    if (isEveryoneRole(role)) {
      throw new InvalidInputError('Everyone can’t have an email.');
    }
    if (!canReach(reach, roleRank(role, positions))) {
      throw new NotAllowedError(RANK_REFUSAL);
    }
    const missing = giving
      ? permissionsNotGivable(
          { wildcard: reach.wildcard, held: reach.permissions },
          role.permissions,
          roles,
        )
      : [];
    if (missing.length > 0) {
      throw new NotAllowedError(
        `You can only add an email to a role whose permissions you hold: ${missing.join(', ')}.`,
      );
    }
    return role;
  }

  private async log(
    userId: string,
    role: Role,
    action: 'role_email_set' | 'role_email_removed',
    before: RoleEmail | null,
    after: string | null,
  ): Promise<void> {
    await this.audit.record({
      chapterId: role.chapter_id,
      actorUserId: userId,
      action,
      targetType: 'role',
      targetId: role.id,
      diff: {
        role_name: role.name,
        email: { from: before?.email ?? null, to: after },
      },
    });
  }
}

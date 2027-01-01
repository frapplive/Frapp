import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BILLING_SETTINGS_PATH, spaceLink } from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import { ServerError } from '#domain/errors/domain-error';
import { billingReminderWords } from '#domain/constants/billing-reminder-words';
import {
  SystemPermissions,
  SystemRoleKeys,
} from '#domain/constants/permissions';
import type { Chapter } from '#domain/entities/chapter.entity';
import {
  BILLING_REMINDER_REPOSITORY,
  type IBillingReminderRepository,
} from '#domain/repositories/billing-reminder.repository.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  billingReminder,
  isFreshReminder,
  type BillingReminder,
} from '#domain/utils/billing-reminders';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from './analytics.service';
import { EMAIL_SEND_CONCURRENCY } from './email-send-pool';
import { NotificationService } from './notification.service';

/** Who a chapter's plan is first for. */
export interface BillingContact {
  user_id: string;
  name: string;
  role: string;
}

/**
 * Given billing by name. A council's treasurer has no key of its own, and a
 * chapter can hand billing to another role.
 */
const managesBilling = (role: { permissions: string[] }) =>
  role.permissions.includes(SystemPermissions.BILLING_MANAGE);

/**
 * Tells a chapter's officers what is coming on its plan (#8877): one push and
 * one email each, or the email alone. The president and the treasurer hear
 * first, and the rest of the exec board once a week is left. When each is due
 * is `billing-reminders.ts`; `billing_reminders` keeps any from going out
 * twice.
 */
@Injectable()
export class BillingReminderService {
  private readonly logger = new Logger(BillingReminderService.name);
  private readonly appOrigin: string;

  constructor(
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapters: IChapterRepository,
    @Inject(BILLING_REMINDER_REPOSITORY)
    private readonly reminders: IBillingReminderRepository,
    @Inject(ROLE_REPOSITORY) private readonly roles: IRoleRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly notifications: NotificationService,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    this.appOrigin = resolveAppOrigin(config);
  }

  /** The sweep: every chapter with a reminder due and not sent yet. */
  async sendDue(now = new Date()): Promise<{ sent: number; failed: number }> {
    const outcomes = [];
    for (const chapter of await this.chapters.findBilled()) {
      outcomes.push(await this.sendFor(chapter, now));
    }
    return {
      sent: outcomes.filter((outcome) => outcome === 'sent').length,
      failed: outcomes.filter((outcome) => outcome === 'failed').length,
    };
  }

  /**
   * Sends what one chapter is due, if anything. Never throws: a webhook calls
   * it after its own work is done, and the next sweep tries again.
   */
  async sendFor(
    chapter: Chapter,
    now = new Date(),
  ): Promise<'sent' | 'failed' | null> {
    const reminder = billingReminder(chapter, now);
    if (!reminder || !isFreshReminder(reminder, now)) return null;
    let claimed = false;
    try {
      const officers = await this.officersOf(chapter.id, reminder.whole_exec);
      if (officers.length === 0) {
        throw new ServerError(
          'no officer holds a role that hears about billing',
        );
      }
      claimed = await this.reminders.claim(chapter.id, reminder);
      if (!claimed) return null;
      const emailed = await this.emailAll(chapter, reminder, officers);
      if (emailed === 0) throw new ServerError('no email went out');
      await this.pushAll(chapter, reminder, officers);
      await this.track(chapter.id, reminder, officers.length, emailed);
      return 'sent';
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'billing-reminder',
        message: `Chapter ${chapter.id}'s ${reminder.kind} reminder didn't go out; the next sweep tries again`,
        error,
        tags: { kind: reminder.kind },
      });
      if (claimed) await this.giveBack(chapter.id, reminder);
      await this.track(chapter.id, reminder, 0, 0);
      return 'failed';
    }
  }

  /** Tells the president and the treasurer something good about the plan. */
  async pushOfficers(
    chapterId: string,
    words: { title: string; body: string },
  ): Promise<void> {
    const officers = await this.officersOf(chapterId, false);
    await this.notifications.notifyMembers(chapterId, officers, {
      ...words,
      priority: 'NORMAL',
      category: 'billing',
      data: { target: { screen: 'billing' } },
    });
  }

  /** The treasurer, or the president while nobody holds that role. */
  async contactOf(chapterId: string): Promise<BillingContact | null> {
    const roles = await this.roles.findByChapter(chapterId);
    const members = await this.members.findByChapter(chapterId);
    const keyed = (key: string) => roles.find((one) => one.system_key === key);
    for (const role of [
      keyed(SystemRoleKeys.TREASURER),
      ...roles.filter(managesBilling),
      keyed(SystemRoleKeys.PRESIDENT),
    ]) {
      const holder =
        role && members.find((member) => member.role_ids.includes(role.id));
      if (!role || !holder) continue;
      const [user] = await this.users.findDisplayIdentitiesByIds([
        holder.user_id,
      ]);
      if (user?.display_name) {
        return {
          user_id: holder.user_id,
          name: user.display_name,
          role: role.name,
        };
      }
    }
    return null;
  }

  private async officersOf(
    chapterId: string,
    wholeExec: boolean,
  ): Promise<string[]> {
    const roles = await this.roles.findByChapter(chapterId);
    const president = roles.find(
      (role) => role.system_key === SystemRoleKeys.PRESIDENT,
    );
    const keys: (string | null)[] = [
      SystemRoleKeys.PRESIDENT,
      SystemRoleKeys.TREASURER,
      ...(wholeExec
        ? [SystemRoleKeys.VICE_PRESIDENT, SystemRoleKeys.SECRETARY]
        : []),
    ];
    // The exec board is whoever stands in the president's tier, whatever the
    // chapter calls it.
    const hears = new Set(
      roles
        .filter(
          (role) =>
            keys.includes(role.system_key) ||
            managesBilling(role) ||
            (wholeExec &&
              role.tier_id !== null &&
              role.tier_id === president?.tier_id),
        )
        .map((role) => role.id),
    );
    const members = await this.members.findByChapter(chapterId);
    return members
      .filter((member) => member.role_ids.some((id) => hears.has(id)))
      .map((member) => member.user_id);
  }

  private async emailAll(
    chapter: Chapter,
    reminder: BillingReminder,
    officers: string[],
  ): Promise<number> {
    const contacts = await this.users.findContactsByIds(officers);
    const went = await mapWithConcurrency(
      contacts.filter((contact) => contact.email),
      EMAIL_SEND_CONCURRENCY,
      (contact) =>
        this.email.sendBillingReminderEmail({
          to: contact.email,
          chapterName: chapter.name,
          reminder,
          billingUrl: spaceLink(
            this.appOrigin,
            BILLING_SETTINGS_PATH,
            chapter.id,
          ),
        }),
    );
    return went.filter(Boolean).length;
  }

  /** The emails went, so a push that can't be sent doesn't send them again. */
  private async pushAll(
    chapter: Chapter,
    reminder: BillingReminder,
    officers: string[],
  ): Promise<void> {
    const { title, line } = billingReminderWords(reminder, chapter.name);
    if (!line) return;
    try {
      await this.notifications.notifyMembers(chapter.id, officers, {
        title,
        body: line,
        priority: 'NORMAL',
        category: 'billing',
        data: { target: { screen: 'billing' } },
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'billing-reminder-push',
        message: `Chapter ${chapter.id}'s ${reminder.kind} push failed; its emails went`,
        error,
      });
    }
  }

  private async giveBack(
    chapterId: string,
    reminder: BillingReminder,
  ): Promise<void> {
    try {
      await this.reminders.release(chapterId, reminder);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'billing-reminder-release',
        message: `Chapter ${chapterId}'s ${reminder.kind} reminder is marked sent and was not`,
        error,
      });
    }
  }

  private track(
    chapterId: string,
    reminder: BillingReminder,
    officers: number,
    emailed: number,
  ): Promise<void> {
    return this.analytics.trackForChapter('billing-reminder-sent', chapterId, {
      of: reminder.kind,
      sent: emailed > 0,
      officers,
      emailed,
    });
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import {
  RUSH_STALE_DAYS_DEFAULT,
  rushDaysBetween,
  rushStaleOn,
} from '@repo/validation';
import { ReportedCron } from './reported-cron.decorator';
import { ReminderDispatchService } from './reminder-dispatch.service';
import { addDays, reminderDayKey, toDateKey } from './sweep-clock';
import { NotificationService } from '../services/notification.service';
import {
  SCHEDULED_JOBS_REPOSITORY,
  type IScheduledJobsRepository,
} from '#domain/repositories/scheduled-jobs.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { RbacService } from '../services/rbac.service';
import { SystemPermissions } from '#domain/constants/permissions';
import { RUSH_NOTIFICATION_CATEGORY } from '#domain/constants/rush';

/**
 * The stale push's body, with the real gap: a prospect who went stale weeks
 * before anyone owned them says weeks, not the chapter's stale days.
 */
function staleBody(
  row: { last_contact_on: string | null; created_at: string },
  todayKey: string,
): string {
  const since = row.last_contact_on ?? row.created_at.slice(0, 10);
  const days = rushDaysBetween(since, todayKey);
  const span = `${days} ${days === 1 ? 'day' : 'days'}`;
  return row.last_contact_on === null
    ? `Nobody has logged a contact in the ${span} since they were added.`
    : `No contact logged in ${span}.`;
}

/**
 * Recruitment's two morning pushes: a follow-up that is due today, and a
 * prospect nobody has talked to for too long. Neither goes out for a chapter
 * with recruitment off.
 */
@Injectable()
export class RushFollowUpSweepService {
  private readonly logger = new Logger(RushFollowUpSweepService.name);

  constructor(
    @Inject(SCHEDULED_JOBS_REPOSITORY)
    private readonly repository: IScheduledJobsRepository,
    private readonly reminders: ReminderDispatchService,
    private readonly notificationService: NotificationService,
    private readonly rbac: RbacService,
  ) {}

  /**
   * Hourly, like the task reminders: a recruitment follow-up and
   * the stale alert go out in their member's morning (#5934).
   */
  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleRushFollowUpSweep(): Promise<void> {
    const now = new Date();
    // Each runs whatever the other does: a failed read in one must not cost
    // the other its hour, which can be one of only three in a morning.
    for (const [site, sweep] of [
      ['rush-follow-up-sweep', () => this.sweepRushFollowUps(now)],
      ['rush-stale-sweep', () => this.sweepRushStale(now)],
    ] as const) {
      try {
        await sweep();
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site,
          message: `${site} failed`,
          error,
        });
      }
    }
  }

  /**
   * Recruitment follow-ups (#5934, `spec/behavior/rush.md` § Contacts, owner
   * and follow-ups): the member a follow-up is for gets a push and an inbox item
   * on the morning it comes due, in their own zone, as a task's due reminder
   * goes out. One push per follow-up day; a follow-up moved to another day
   * gets that day's.
   *
   * Sent only while the member can still work prospects (`rush:add`), checked
   * once the claim is won.
   */
  async sweepRushFollowUps(now: Date): Promise<{ sent: number }> {
    const rows = await this.repository.findRushFollowUpsDueBetween(
      toDateKey(addDays(now, -1)),
      toDateKey(addDays(now, 1)),
    );
    if (rows.length === 0) return { sent: 0 };
    const zones = await this.notificationService.timeZonesFor(
      rows.map((row) => row.follow_up_user_id),
    );

    let sent = 0;
    for (const row of rows) {
      try {
        const todayKey = reminderDayKey(
          now,
          zones.get(row.follow_up_user_id) ?? null,
        );
        if (todayKey === null || row.follow_up_on !== todayKey) continue;
        const claimed = await this.reminders.claimAndNotify({
          chapterId: row.chapter_id,
          entityType: 'RUSH_CANDIDATE',
          entityId: row.id,
          threshold: 'FOLLOW_UP',
          dueDate: row.follow_up_on,
          recipients: () =>
            this.rushWorker(row.chapter_id, row.follow_up_user_id),
          resolveFailureLevel: 'warning',
          title: `Follow up with ${row.display_name} today`,
          // Never what to do: that is the chapter's words about the prospect,
          // and a push shows on a lock screen (`rush.md`: no push carries a
          // note). The prospect's screen says it.
          body: 'Your follow-up is due today.',
          category: RUSH_NOTIFICATION_CATEGORY,
          target: { screen: 'rush', candidateId: row.id },
        });
        if (claimed) sent += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'rush-follow-up-sweep-candidate',
          message: `rush follow-up sweep: candidate ${row.id} failed`,
          error,
        });
      }
    }
    if (sent > 0) this.logger.log(`rush follow-up sweep: sent ${sent}`);
    return { sent };
  }

  /**
   * The stale alert (#5934): an open candidate nobody has logged a contact
   * with for the chapter's stale days (default 7) needs a follow-up, and its
   * owner is told once, on their morning. "Once" is per stretch without
   * contact: the claim is keyed on the day it went stale, so a contact
   * logged later and another quiet stretch tell them again. A candidate with
   * no owner is flagged on the screens only.
   */
  async sweepRushStale(now: Date): Promise<{ sent: number }> {
    const rows = await this.repository.findOwnedOpenRushCandidates();
    if (rows.length === 0) return { sent: 0 };
    const chapterStaleDays = await this.repository.findRushStaleDays(
      rows.map((row) => row.chapter_id),
    );
    const zones = await this.notificationService.timeZonesFor(
      rows.map((row) => row.owner_id),
    );

    let sent = 0;
    for (const row of rows) {
      try {
        const todayKey = reminderDayKey(now, zones.get(row.owner_id) ?? null);
        if (todayKey === null) continue;
        const staleDays =
          chapterStaleDays.get(row.chapter_id) ?? RUSH_STALE_DAYS_DEFAULT;
        const staleOn = rushStaleOn(row, staleDays);
        if (staleOn === null || staleOn > todayKey) continue;
        const claimed = await this.reminders.claimAndNotify({
          chapterId: row.chapter_id,
          entityType: 'RUSH_CANDIDATE',
          entityId: row.id,
          threshold: 'STALE',
          dueDate: staleOn,
          recipients: () => this.rushWorker(row.chapter_id, row.owner_id),
          resolveFailureLevel: 'warning',
          title: `${row.display_name} needs a follow-up`,
          body: staleBody(row, todayKey),
          category: RUSH_NOTIFICATION_CATEGORY,
          target: { screen: 'rush', candidateId: row.id },
        });
        if (claimed) sent += 1;
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'rush-stale-sweep-candidate',
          message: `rush stale sweep: candidate ${row.id} failed`,
          error,
        });
      }
    }
    if (sent > 0) this.logger.log(`rush stale sweep: sent ${sent}`);
    return { sent };
  }

  /** `[userId]` while they can still work prospects in the chapter, else `[]`. */
  private async rushWorker(
    chapterId: string,
    userId: string,
  ): Promise<string[]> {
    const can = await this.rbac.memberHasAnyPermission(chapterId, userId, [
      SystemPermissions.RUSH_ADD,
    ]);
    return can ? [userId] : [];
  }
}

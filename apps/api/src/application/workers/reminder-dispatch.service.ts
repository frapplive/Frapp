import { Inject, Injectable, Logger } from '@nestjs/common';
import type { SentNotificationCategory } from '@repo/validation';
import { NotificationService } from '../services/notification.service';
import {
  SCHEDULED_JOBS_REPOSITORY,
  type IScheduledJobsRepository,
} from '#domain/repositories/scheduled-jobs.repository.interface';
import {
  dispatchSweepId,
  type DispatchEntityType,
  type DispatchThreshold,
} from '#domain/entities';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/**
 * Sends a scheduled reminder at most once, whichever replica gets to it: the
 * sweep finds what is due and says who hears and what, and this claims the
 * reminder in `scheduled_notification_dispatches`, sends it, and gives the
 * claim back when nobody got it.
 */
@Injectable()
export class ReminderDispatchService {
  private readonly logger = new Logger(ReminderDispatchService.name);

  constructor(
    @Inject(SCHEDULED_JOBS_REPOSITORY)
    private readonly repository: IScheduledJobsRepository,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Claim a reminder, then deliver it to every recipient.
   *
   * Claiming before sending is what keeps two replicas from double-notifying.
   * The two failure modes that buys are both handled here rather than left to
   * callers:
   *
   * - **Every send failed.** The claim is released so the next sweep retries;
   *   otherwise one transient error would suppress that reminder forever.
   * - **Some sends failed.** The claim is kept — retrying would re-notify the
   *   recipients who already got it — and the shortfall is reported under the
   *   sweep's own site, not per recipient, at most once per window however
   *   many entities fall short. Partial delivery still counts as sent.
   *
   * Recipients are deduped and delivered independently, so one member's
   * failure cannot silence another's; that matters for overdue tasks, where
   * the spec requires both the assignee and the assigner to hear about it.
   *
   * `recipients` may be a **thunk**, resolved only once the claim is won. The
   * task due-soon sweeps already hold their recipient
   * ids on the row, so they pass an array; a sweep whose audience costs a
   * query — the pre-event reminder reads the whole chapter roster, the
   * overdue-task push reads the assigner's membership — passes a function
   * instead, and the losing ticks then cost one failed insert rather than a
   * read they throw away. Resolving to an empty list is treated as
   * "delivered to zero" below, so the claim is released rather than stranded.
   */
  async claimAndNotify(params: {
    chapterId: string;
    entityType: DispatchEntityType;
    entityId: string;
    threshold: DispatchThreshold;
    dueDate: string;
    recipients: string[] | (() => Promise<string[]>);
    /**
     * How a rejected thunk reports. `error` (the default) suits a reminder
     * whose window is a few ticks wide, where a release is close to dropped
     * work; a sweep that will retry for days passes `warning`.
     */
    resolveFailureLevel?: 'error' | 'warning';
    title: string;
    body: string;
    category: SentNotificationCategory;
    target: Record<string, unknown>;
  }): Promise<boolean> {
    const claimed = await this.repository.claimDispatch(
      params.chapterId,
      params.entityType,
      params.entityId,
      params.threshold,
      params.dueDate,
    );
    if (!claimed) return false;
    const sweep = dispatchSweepId(params.entityType, params.threshold);

    // Resolved after the claim, so a thunk's cost is paid only by the tick
    // that actually sends. A rejection here would strand the claim, so it is
    // caught and treated as "delivered to zero", which releases below.
    let resolved: string[];
    try {
      resolved =
        typeof params.recipients === 'function'
          ? await params.recipients()
          : params.recipients;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: params.resolveFailureLevel ?? 'error',
        site: `scheduled-reminder-resolve-recipients:${sweep}`,
        message: `${params.entityType} ${params.entityId} (${params.threshold}): could not resolve recipients`,
        error,
      });
      resolved = [];
    }

    const recipients = [...new Set(resolved)];
    let delivered = 0;

    if (recipients.length > 0) {
      try {
        const result = await this.notificationService.notifyMembers(
          params.chapterId,
          recipients,
          {
            title: params.title,
            body: params.body,
            category: params.category,
            data: { target: params.target },
          },
        );
        delivered =
          result.insertedUserIds.length +
          result.preferenceSkippedUserIds.length;
        if (result.failedUserIds.length > 0) {
          const failedChunks =
            result.failedChunks && result.failedChunks.length > 0
              ? result.failedChunks
              : [{ count: result.failedUserIds.length, cause: undefined }];
          for (const chunk of failedChunks) {
            reportCaughtFailure(this.logger, {
              level: 'warning',
              site: `scheduled-reminder-delivery:${sweep}`,
              message: `${params.entityType} ${params.entityId} (${params.threshold}): delivery to ${chunk.count} recipient(s) failed`,
              ...(chunk.cause !== undefined ? { error: chunk.cause } : {}),
            });
          }
        }
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: `scheduled-reminder-delivery:${sweep}`,
          message: `${params.entityType} ${params.entityId} (${params.threshold}): delivery to ${recipients.length} recipients failed`,
          error,
        });
      }
    }

    if (delivered === 0) {
      await this.repository.releaseDispatch(
        params.chapterId,
        params.entityType,
        params.entityId,
        params.threshold,
        params.dueDate,
      );
      return false;
    }

    if (delivered < recipients.length) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: `scheduled-reminder-partial-delivery:${sweep}`,
        message: `${params.entityType} ${params.entityId} (${params.threshold}): delivered to ${delivered}/${recipients.length} recipients; not retrying`,
      });
    }
    return true;
  }
}

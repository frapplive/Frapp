import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PlanCancelReason } from '@repo/validation';
import {
  BILLING_PROVIDER,
  isEndedSubscription,
  subscriptionTerms,
  type IBillingProvider,
  type SubscriptionWebhookObject,
} from '#domain/adapters/billing.interface';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import type { Chapter } from '#domain/entities/chapter.entity';
import {
  InvalidInputError,
  NotFoundError,
  ServerError,
} from '#domain/errors/domain-error';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  PLAN_CANCELLATION_REPOSITORY,
  type IPlanCancellationRepository,
  type PlanCancellation,
} from '#domain/repositories/plan-cancellation.repository.interface';
import {
  cancelTakesEffect,
  planOffer,
  summerOff,
} from '#domain/utils/plan-offers';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  BillingService,
  stripeNow,
  type ChapterBillingStatus,
} from './billing.service';

/** How long a cancellation's email is still tried for. */
const EMAIL_FOR_MS = 7 * 24 * 60 * 60_000;

interface Plan {
  chapter: Chapter & { subscription_id: string };
  live: SubscriptionWebhookObject;
  now: Date;
}

/**
 * Canceling, the one thing offered instead, and summer off (#8877), all in
 * Frapp and none on Stripe's page. Each is decided on what Stripe says at that
 * moment, not on the copy, and answers with the plan as it is after.
 */
@Injectable()
export class PlanChangeService {
  private readonly logger = new Logger(PlanChangeService.name);

  constructor(
    @Inject(BILLING_PROVIDER) private readonly provider: IBillingProvider,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapters: IChapterRepository,
    @Inject(PLAN_CANCELLATION_REPOSITORY)
    private readonly cancellations: IPlanCancellationRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly billing: BillingService,
  ) {}

  /** Cancels the plan. One already canceled is left as it is. */
  async cancel(
    chapterId: string,
    said: { reason?: PlanCancelReason; comment?: string } = {},
  ): Promise<ChapterBillingStatus> {
    const changed = await this.change(chapterId, ({ chapter, live, now }) => {
      if (chapter.subscription_ends_at) return null;
      const paidThrough = cancelTakesEffect(chapter, now);
      const summer = summerOff(chapter, now);
      return this.provider.cancelSubscription(live, {
        at: !paidThrough
          ? 'now'
          : summer?.state === 'taken'
            ? { paidThrough }
            : 'period_end',
        reason: said.reason,
      });
    });
    if (changed) await this.keepWhatTheySaid(chapterId, said);
    return this.billing.getChapterBillingStatus(chapterId);
  }

  /** Takes a cancel back before it happens. */
  async keep(chapterId: string): Promise<ChapterBillingStatus> {
    await this.change(chapterId, ({ chapter, live }) =>
      chapter.subscription_ends_at
        ? this.provider.keepSubscription(live)
        : null,
    );
    return this.billing.getChapterBillingStatus(chapterId);
  }

  async takeHalfOff(chapterId: string): Promise<ChapterBillingStatus> {
    await this.change(chapterId, ({ chapter, live, now }) => {
      if (chapter.half_off_next) return null;
      if (planOffer(chapter, now) !== 'half_off') {
        throw new InvalidInputError('This offer is not open to the chapter.');
      }
      return this.provider.takeHalfOff(live);
    });
    return this.billing.getChapterBillingStatus(chapterId);
  }

  async takeSummerOff(chapterId: string): Promise<ChapterBillingStatus> {
    await this.change(chapterId, ({ chapter, live, now }) => {
      const summer = summerOff(chapter, now);
      if (summer && summer.state !== 'open') return null;
      if (!summer) {
        throw new InvalidInputError('The chapter has no summer off to take.');
      }
      return this.provider.setSummerOff(live, {
        from: summer.from,
        until: summer.ends,
      });
    });
    return this.billing.getChapterBillingStatus(chapterId);
  }

  /**
   * Gives a summer off up. One that hasn't begun costs nothing. One that has
   * is charged that day, so the caller has to have said so (`payToday`).
   */
  async endSummerOff(
    chapterId: string,
    payToday: boolean,
  ): Promise<ChapterBillingStatus> {
    await this.change(chapterId, ({ chapter, live, now }) => {
      const summer = summerOff(chapter, now);
      if (!summer || summer.state === 'open') return null;
      const on = summer.state === 'on';
      if (on && !payToday) {
        throw new InvalidInputError(
          'The summer off has begun, so coming back is charged today.',
        );
      }
      return this.provider.setSummerOff(live, {
        giveUp: on ? 'now' : summer.from,
      });
    });
    return this.billing.getChapterBillingStatus(chapterId);
  }

  /** The sweep: what officers said was missing and nobody was emailed about. */
  async emailUnsent(now = new Date()): Promise<number> {
    const waiting = await this.cancellations.findUnsent(
      new Date(now.getTime() - EMAIL_FOR_MS),
    );
    let sent = 0;
    for (const cancellation of waiting) {
      if (await this.emailTeam(cancellation)) sent += 1;
    }
    return sent;
  }

  /**
   * Reads the subscription from Stripe, changes it, and stores the answer.
   * False when there was nothing to change.
   */
  private async change(
    chapterId: string,
    make: (plan: Plan) => Promise<SubscriptionWebhookObject> | null,
  ): Promise<boolean> {
    const chapter = await this.chapters.findById(chapterId);
    if (!chapter) throw new NotFoundError('Chapter not found');
    const { subscription_id } = chapter;
    if (!subscription_id) {
      throw new InvalidInputError('Chapter has no subscription to change.');
    }
    try {
      const live = await this.provider.getSubscription(subscription_id);
      if (!live) {
        throw new ServerError(`Stripe has no subscription ${subscription_id}`);
      }
      const readAt = stripeNow();
      if (isEndedSubscription(live.status)) {
        await this.billing.storeSubscription(chapter, live, readAt);
        return false;
      }
      // Brings the copy up to date first, so the rules below read the truth.
      const current = {
        ...chapter,
        ...subscriptionTerms(live),
        subscription_id,
        subscription_status: this.billing.statusOf(live),
      };
      const after = await make({ chapter: current, live, now: new Date() });
      await this.billing.storeSubscription(chapter, after ?? live, readAt);
      return after !== null;
    } catch (error) {
      if (error instanceof InvalidInputError) throw error;
      throw this.billing.stripeUnavailable(
        `Failed to change chapter ${chapterId}'s plan`,
        error,
      );
    }
  }

  /** The plan is canceled by now, so nothing here may fail the request. */
  private async keepWhatTheySaid(
    chapterId: string,
    { reason, comment }: { reason?: PlanCancelReason; comment?: string },
  ): Promise<void> {
    try {
      const saved = await this.cancellations.record({
        chapter_id: chapterId,
        reason: reason ?? null,
        comment: comment?.trim() || null,
      });
      if (reason === 'missing_something') await this.emailTeam(saved);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'plan-cancellation-record',
        message: `Chapter ${chapterId} canceled and its reason was not kept`,
        error,
      });
    }
  }

  private async emailTeam(cancellation: PlanCancellation): Promise<boolean> {
    let claimed = false;
    try {
      claimed = await this.cancellations.claimEmail(cancellation.id);
      if (!claimed) return false;
      const chapter = await this.chapters.findById(cancellation.chapter_id);
      const sent = await this.email.sendPlanCanceledEmail({
        chapterName: chapter?.name ?? null,
        comment: cancellation.comment,
      });
      if (!sent) throw new ServerError('the email was refused');
      return true;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'plan-cancellation-email',
        message: `The team's email about cancellation ${cancellation.id} didn't go out; the next sweep tries again`,
        error,
      });
      if (claimed) await this.release(cancellation.id);
      return false;
    }
  }

  private async release(id: string): Promise<void> {
    try {
      await this.cancellations.releaseEmail(id);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'plan-cancellation-release',
        message: `Cancellation ${id} is marked emailed and was not`,
        error,
      });
    }
  }
}

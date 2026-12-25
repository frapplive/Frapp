import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { BILLING_TIME_ZONE } from '#domain/utils/billing-day';
import { BillingReminderService } from '../services/billing-reminder.service';
import { BillingService } from '../services/billing.service';
import { FreeMonthsService } from '../services/free-months.service';
import { PlanChangeService } from '../services/plan-change.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * What a chapter's plan needs on a clock (#8877). Replicas may tick at once:
 * two that open the same subscription get the same one back from Stripe, a
 * re-read writes the same copy, and a reminder is claimed before it is sent.
 */
@Injectable()
export class BillingSweepService {
  private readonly logger = new Logger(BillingSweepService.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly billing: BillingService,
    private readonly reminders: BillingReminderService,
    private readonly plan: PlanChangeService,
    private readonly freeMonths: FreeMonthsService,
  ) {}

  /**
   * Opens the subscription of every chapter that has none yet: one that just
   * started, or one that started while Stripe was down.
   */
  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleMissingSubscriptions(): Promise<void> {
    await this.alone('start', async () => {
      const { started, failed } =
        await this.billing.startMissingSubscriptions();
      if (started + failed > 0) {
        this.logger.log(`subscriptions: ${started} started, ${failed} not`);
      }
    });
  }

  /** Reads every subscription back from Stripe, before the day's reminders. */
  @ReportedCron('30 9 * * *', { timeZone: BILLING_TIME_ZONE })
  async handleSubscriptionCheck(): Promise<void> {
    await this.alone('check', async () => {
      const { corrected, failed } = await this.billing.checkSubscriptions();
      if (corrected + failed > 0) {
        this.logger.log(
          `subscription check: ${corrected} corrected, ${failed} not read`,
        );
      }
    });
  }

  /** By day, so nobody hears about money at night. A retry is an hour later. */
  @ReportedCron('0 10-17 * * *', { timeZone: BILLING_TIME_ZONE })
  async handleBillingReminders(): Promise<void> {
    await this.alone('remind', async () => {
      const { sent, failed } = await this.reminders.sendDue();
      if (sent + failed > 0) {
        this.logger.log(`billing reminders: ${sent} sent, ${failed} not`);
      }
    });
  }

  /** Emails the team what a canceling chapter said, where the first try failed. */
  @ReportedCron(CronExpression.EVERY_30_MINUTES)
  async handleCancellationEmails(): Promise<void> {
    await this.alone('cancellations', async () => {
      const sent = await this.plan.emailUnsent();
      if (sent > 0) this.logger.log(`cancellations: ${sent} emailed`);
    });
  }

  /** By day, because both chapters are told as their months land. */
  @ReportedCron('5 10-17 * * *', { timeZone: BILLING_TIME_ZONE })
  async handleFreeMonths(): Promise<void> {
    await this.alone('free-months', async () => {
      const { given, failed } = await this.freeMonths.sweep();
      if (given + failed > 0) {
        this.logger.log(`free months: ${given} given, ${failed} not`);
      }
    });
  }

  private async alone(job: string, run: () => Promise<void>): Promise<void> {
    if (this.running.has(job)) return;
    this.running.add(job);
    try {
      await run();
    } finally {
      this.running.delete(job);
    }
  }
}

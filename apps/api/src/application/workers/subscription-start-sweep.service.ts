import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { BillingService } from '../services/billing.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Opens the Stripe subscription of every chapter that has none yet (#8877):
 * one that just started, one that started while Stripe was down, and one from
 * before chapters had them. Two replicas opening the same one get the same
 * customer and subscription back from Stripe. Ticks on one replica don't overlap.
 */
@Injectable()
export class SubscriptionStartSweepService {
  private readonly logger = new Logger(SubscriptionStartSweepService.name);
  private running = false;

  constructor(private readonly billing: BillingService) {}

  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleMissingSubscriptions(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { started, failed } =
        await this.billing.startMissingSubscriptions();
      if (started + failed > 0) {
        this.logger.log(`subscriptions: ${started} started, ${failed} not`);
      }
    } finally {
      this.running = false;
    }
  }
}

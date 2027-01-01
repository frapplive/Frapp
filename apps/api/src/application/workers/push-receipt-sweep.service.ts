import { Injectable } from '@nestjs/common';
import { ReportedCron } from './reported-cron.decorator';
import { NotificationService } from '../services/notification.service';

/** Learns which pushes Apple and Google refused after Expo took them. */
@Injectable()
export class PushReceiptSweepService {
  constructor(private readonly notificationService: NotificationService) {}

  /**
   * Every 15 minutes: read the receipts of pushes Expo accepted, so a push
   * Apple or Google refused afterwards is counted, reported and its dead
   * token pruned (#1517, #8049). Takes no claim: two replicas reading the
   * same receipts prune and delete the same rows, which is harmless. Anything
   * that throws, `@ReportedCron` reports, and the rows wait for the next tick.
   */
  @ReportedCron('0 */15 * * * *')
  async handlePushReceiptSweep(): Promise<void> {
    await this.notificationService.sweepPushReceipts(new Date());
  }
}

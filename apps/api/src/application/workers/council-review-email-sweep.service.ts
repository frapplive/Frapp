import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { CouncilReviewService } from '../services/council-review.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Sends the council review emails still owed (#8756): one that didn't go
 * out, one whose API died mid-send, and the team's reminder about a council
 * nobody has answered. `claim_council_review_mail` hands each out once, so on
 * several replicas each is sent once a try. Ticks on one replica don't
 * overlap.
 */
@Injectable()
export class CouncilReviewEmailSweepService {
  private readonly logger = new Logger(CouncilReviewEmailSweepService.name);
  private running = false;

  constructor(private readonly reviews: CouncilReviewService) {}

  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleCouncilReviewEmails(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { sent, failed } = await this.reviews.sendDue();
      if (sent + failed > 0) {
        this.logger.log(`council review emails: ${sent} sent, ${failed} not`);
      }
    } finally {
      this.running = false;
    }
  }
}

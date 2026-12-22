import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { InterestFormService } from '../services/interest-form.service';

/**
 * Tries again the "your details went to the council" emails that didn't go
 * out when a chapter's form PNMs were pushed up (#5985, item 6;
 * `ifc-recruitment.md` § Before the chapter's council link is accepted).
 *
 * Every 30 minutes: `claim_push_up_emails` hands out the due ones, each
 * claimed for one try under `skip locked`, so on several replicas each email
 * is sent once a try. The back-off and the last try live in the claim; this
 * only sends and clears (`InterestFormService.retryPushUpEmails`). Ticks on
 * one replica don't overlap.
 */
@Injectable()
export class InterestFormEmailSweepService {
  private readonly logger = new Logger(InterestFormEmailSweepService.name);
  private running = false;

  constructor(private readonly interestForms: InterestFormService) {}

  @ReportedCron(CronExpression.EVERY_30_MINUTES)
  async handlePushUpEmailRetry(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { sent, failed } = await this.interestForms.retryPushUpEmails();
      if (sent > 0) {
        this.logger.log(
          `push-up email retry: ${sent} sent, ${failed} not sent`,
        );
      }
    } finally {
      this.running = false;
    }
  }
}

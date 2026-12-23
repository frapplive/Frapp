import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { SuggestionMailService } from '../services/suggestion-mail.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Sends the suggestions board's emails still owed to Frapp's team (#8869).
 * `claim_suggestion_mail` hands each out once, so on several replicas each is
 * sent once a try. Ticks on one replica don't overlap.
 */
@Injectable()
export class SuggestionEmailSweepService {
  private readonly logger = new Logger(SuggestionEmailSweepService.name);
  private running = false;

  constructor(private readonly mail: SuggestionMailService) {}

  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleSuggestionEmails(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { sent, failed } = await this.mail.sendDue();
      if (sent + failed > 0) {
        this.logger.log(`suggestion emails: ${sent} sent, ${failed} not`);
      }
    } finally {
      this.running = false;
    }
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { SharedReportMailService } from '../services/shared-report-mail.service';
import { SuggestionMailService } from '../services/suggestion-mail.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Sends the emails still owed to Frapp's team: the suggestions board's (#8869),
 * and those about a message reported between chapters. Each claim hands a row
 * out once, so on several replicas each is sent once a try. Ticks on one
 * replica don't overlap.
 */
@Injectable()
export class SuggestionEmailSweepService {
  private readonly logger = new Logger(SuggestionEmailSweepService.name);
  private running = false;

  constructor(
    private readonly suggestions: SuggestionMailService,
    private readonly reports: SharedReportMailService,
  ) {}

  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleSuggestionEmails(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      // Both run even when one fails, and each failure is reported: this one
      // here, the other by the tick it ends.
      const [suggestions, reports] = await Promise.allSettled([
        this.suggestions.sendDue(),
        this.reports.sendDue(),
      ]);
      if (reports.status === 'rejected') {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'shared-report-email-sweep',
          message: 'emails about reported messages: skipping this tick',
          error: reports.reason,
        });
      }
      if (suggestions.status === 'rejected') throw suggestions.reason;
      if (reports.status === 'rejected') return;
      const sent = suggestions.value.sent + reports.value.sent;
      const failed = suggestions.value.failed + reports.value.failed;
      if (sent + failed > 0) {
        this.logger.log(`team emails: ${sent} sent, ${failed} not`);
      }
    } finally {
      this.running = false;
    }
  }
}

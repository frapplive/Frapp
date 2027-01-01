import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { ChatReportService } from '../services/chat-report.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/** Finishes releasing what a resolved chat report held (#2481). */
@Injectable()
export class ChatReportEvidenceSweepService {
  private readonly logger = new Logger(ChatReportEvidenceSweepService.name);

  constructor(private readonly chatReports: ChatReportService) {}

  /**
   * Hourly: release what resolved chat reports held when the release at
   * resolve time did not finish (#2481). Nothing is time-critical here — the
   * objects are orphans until then, not exposures, since only an open report's
   * evidence is ever signed.
   *
   * The read throws on a query error, so it is caught here to say what
   * failed. Each report's own release is caught inside the service. Safe on
   * every replica: a release deletes only what nothing holds, and deleting a
   * gone object succeeds.
   */
  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleChatReportEvidenceSweep(): Promise<void> {
    try {
      const released = await this.chatReports.sweepPendingEvidenceReleases(
        new Date(),
      );
      if (released > 0) {
        this.logger.log(
          `chat report evidence sweep: released ${released} resolved reports' attachments`,
        );
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'chat-report-evidence-sweep-read',
        message:
          'chat report evidence sweep: could not read the pending releases; skipping this tick',
        error,
      });
    }
  }
}

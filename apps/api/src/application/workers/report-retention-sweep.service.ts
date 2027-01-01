import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { ReportRetentionService } from '../services/report-retention.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';

/**
 * Deletes generated report PDFs past their retention window
 * (`spec/behavior/data-retention.md`).
 *
 * Hourly rather than daily: the window is 24h, so an hourly tick deletes an
 * expired export within an hour of it expiring instead of leaving a
 * PII-bearing snapshot for up to a further day.
 *
 * Takes no claim: deleting a file that is already gone succeeds, so two
 * replicas running at once do no harm. The service owns the whole sweep,
 * because its work list comes from storage rather than a table.
 */
@Injectable()
export class ReportRetentionSweepService {
  private readonly logger = new Logger(ReportRetentionSweepService.name);

  constructor(private readonly reportRetention: ReportRetentionService) {}

  /**
   * `@ReportedCron` would report a failure to list the bucket too, under
   * `cron:<handler>` (#3498). The catch names what failed: its own site, and a
   * log line that says the tick was skipped and why.
   */
  @ReportedCron(CronExpression.EVERY_HOUR)
  async handleReportRetentionSweep(): Promise<void> {
    try {
      await this.reportRetention.sweepExpiredReports(new Date());
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'report-retention-sweep-enumerate',
        message:
          'report retention sweep: could not enumerate the reports bucket; skipping this tick',
        error,
      });
    }
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { CouncilSchoolService } from '../services/council-school.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Sends the school share emails still owed (#8827): one that didn't go out,
 * and one whose council was waiting on Frapp's approval when it was added.
 * `claim_council_school_mail` hands each out once a try, on any replica.
 */
@Injectable()
export class CouncilSchoolEmailSweepService {
  private readonly logger = new Logger(CouncilSchoolEmailSweepService.name);
  private running = false;

  constructor(private readonly school: CouncilSchoolService) {}

  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleCouncilSchoolEmails(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { sent, failed } = await this.school.sendDue();
      if (sent + failed > 0) {
        this.logger.log(`school share emails: ${sent} sent, ${failed} not`);
      }
    } finally {
      this.running = false;
    }
  }
}

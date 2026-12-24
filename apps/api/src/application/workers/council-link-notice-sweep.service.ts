import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { CouncilLinkNoticeService } from '../services/affiliation/council-link-notice.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Sends the council link notices still owed (#8916): a reminder that is due,
 * an invite whose council was just approved, and one whose API died
 * mid-send. `claim_council_link_notices` hands each out once, so on several
 * replicas each is sent once a try. Ticks on one replica don't overlap.
 */
@Injectable()
export class CouncilLinkNoticeSweepService {
  private readonly logger = new Logger(CouncilLinkNoticeSweepService.name);
  private running = false;

  constructor(private readonly notices: CouncilLinkNoticeService) {}

  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleCouncilLinkNotices(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { sent, failed } = await this.notices.sendDue();
      if (sent + failed > 0) {
        this.logger.log(`council link notices: ${sent} sent, ${failed} not`);
      }
    } finally {
      this.running = false;
    }
  }
}

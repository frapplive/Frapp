import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { CouncilChapterInviteService } from '../services/affiliation/council-chapter-invite.service';
import { CouncilLinkNoticeService } from '../services/affiliation/council-link-notice.service';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Sends the council link notices still owed (#8916): a reminder that is due,
 * an invite whose council was just approved, and one whose API died
 * mid-send. The same for a chapter that isn't on Frapp yet (#9071). Each claim
 * hands a row out once, so on several replicas each is sent once a try. Ticks
 * on one replica don't overlap.
 */
@Injectable()
export class CouncilLinkNoticeSweepService {
  private readonly logger = new Logger(CouncilLinkNoticeSweepService.name);
  private running = false;

  constructor(
    private readonly notices: CouncilLinkNoticeService,
    private readonly invites: CouncilChapterInviteService,
  ) {}

  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleCouncilLinkNotices(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      // Both run even when one fails, and either failure is reported.
      const [notices, invites] = await Promise.allSettled([
        this.notices.sendDue(),
        this.invites.sendDue(),
      ]);
      if (notices.status === 'rejected') throw notices.reason;
      if (invites.status === 'rejected') throw invites.reason;
      const sent = notices.value.sent + invites.value.sent;
      const failed = notices.value.failed + invites.value.failed;
      if (sent + failed > 0) {
        this.logger.log(`council link notices: ${sent} sent, ${failed} not`);
      }
    } finally {
      this.running = false;
    }
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TEAM_REPORTS_PATH } from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import {
  CHAT_MESSAGE_REPORT_REPOSITORY,
  type ClaimedReportMail,
  type IChatMessageReportRepository,
} from '#domain/repositories/chat-moderation.repository.interface';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from './analytics.service';
import {
  sendDueTeamMail,
  sendNewTeamMail,
  type OwedTeamMail,
} from './owed-team-mail';

const EMAILED = 'reported-message-emailed';

/**
 * Tells Frapp's team that something was reported between chapters
 * (`spec/behavior/chat/between-chapters.md`). The email says only why
 * and links to the page: an inbox checks nobody, and the page does.
 */
@Injectable()
export class SharedReportMailService {
  private readonly logger = new Logger(SharedReportMailService.name);
  private readonly owed: OwedTeamMail<ClaimedReportMail>;

  constructor(
    @Inject(CHAT_MESSAGE_REPORT_REPOSITORY)
    private readonly reports: IChatMessageReportRepository,
    @Inject(EMAIL_PROVIDER) email: IEmailProvider,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    const url = `${resolveAppOrigin(config)}${TEAM_REPORTS_PATH}`;
    this.owed = {
      logger: this.logger,
      site: 'shared-report',
      claim: (limit, id) => reports.claimMail(limit, id),
      send: ({ reason, about }) =>
        email.sendSharedReportEmail({ reason, about, url }),
      markSent: ({ id }) => reports.markMailed(id),
      // An event needs a chapter: a deleted one has none to send it for, and
      // nobody reported someone whose requests keep being declined.
      record: async ({ reporter_chapter_id }, tried) => {
        if (!reporter_chapter_id) return;
        await analytics.trackForChapter(EMAILED, reporter_chapter_id, tried);
      },
    };
  }

  /** The first try, for the report just filed. Never throws. */
  async sendNew(id: string, reporterChapterId: string): Promise<void> {
    if (await sendNewTeamMail(this.owed, id)) return;
    await this.analytics.trackForChapter(EMAILED, reporterChapterId, {
      sent: false,
      attempt: 0,
    });
  }

  /**
   * The sweep: every email that is due. It first reports whoever's requests keep
   * being declined, and a failure there holds up no other email.
   */
  async sendDue(): Promise<{ sent: number; failed: number }> {
    try {
      await this.reports.reportDeclinedRequests();
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'declined-requests-sweep',
        message: 'Could not look for people whose requests keep being declined',
        error,
      });
    }
    return sendDueTeamMail(this.owed);
  }
}

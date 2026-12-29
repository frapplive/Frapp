import { Module } from '@nestjs/common';
import { SharedReportMailService } from '../../application/services/shared-report-mail.service';
import { SupabaseChatMessageReportRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message-report.repository';
import { CHAT_MESSAGE_REPORT_REPOSITORY } from '#domain/repositories/chat-moderation.repository.interface';
import { AnalyticsModule } from '../analytics/analytics.module';
import { EmailModule } from '../email/email.module';

/**
 * The email Frapp's team gets about a report between chapters. Apart from
 * `ChatModule`, which files the report and tries the email first, because
 * `SuggestionModule`'s sweep of the team's mail sends the ones that didn't go.
 */
@Module({
  imports: [AnalyticsModule, EmailModule],
  providers: [
    SharedReportMailService,
    {
      provide: CHAT_MESSAGE_REPORT_REPOSITORY,
      useClass: SupabaseChatMessageReportRepository,
    },
  ],
  exports: [SharedReportMailService, CHAT_MESSAGE_REPORT_REPOSITORY],
})
export class SharedReportMailModule {}

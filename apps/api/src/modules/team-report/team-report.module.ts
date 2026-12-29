import { Module } from '@nestjs/common';
import { TeamReportService } from '../../application/services/team-report.service';
import { TeamReportController } from '../../interface/controllers/team-report.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ChatModule } from '../chat/chat.module';
import { SharedReportMailModule } from '../shared-report-mail/shared-report-mail.module';

/**
 * `AuthModule` → `AuthSyncInterceptor` keeps the reviewer's own row.
 * `ChatModule` → a report is closed, and its message removed, by the service
 * officers use. `ChannelAccessModule` → the stops. `SharedReportMailModule` →
 * the reports.
 */
@Module({
  imports: [
    AnalyticsModule,
    AuthModule,
    ChannelAccessModule,
    ChatModule,
    SharedReportMailModule,
  ],
  controllers: [TeamReportController],
  providers: [AuthSyncInterceptor, TeamReportService],
})
export class TeamReportModule {}

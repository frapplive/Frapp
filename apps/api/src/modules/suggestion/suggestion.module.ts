import { Module } from '@nestjs/common';
import { SuggestionMailService } from '../../application/services/suggestion-mail.service';
import { SuggestionService } from '../../application/services/suggestion.service';
import { SuggestionTeamService } from '../../application/services/suggestion-team.service';
import { SuggestionEmailSweepService } from '../../application/workers/suggestion-email-sweep.service';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseSuggestionRepository } from '../../infrastructure/supabase/repositories/supabase-suggestion.repository';
import {
  SuggestionController,
  SuggestionTeamController,
} from '../../interface/controllers/suggestion.controller';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { SUGGESTION_REPOSITORY } from '#domain/repositories/suggestion.repository.interface';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { ChatBlockModule } from '../chat-block/chat-block.module';
import { EmailModule } from '../email/email.module';
import { NotificationModule } from '../notification/notification.module';
import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';
import { SharedReportMailModule } from '../shared-report-mail/shared-report-mail.module';

/**
 * The suggestions board (#8869). `ChatBlockModule` → blocking someone in your
 * own chapter is the block chat has; `NotificationModule` → who hears that
 * Frapp answered or built one; `EmailModule` → the team hears of each new one,
 * and `SharedReportMailModule` → its sweep also sends what's owed about reports
 * between chapters.
 */
@Module({
  imports: [
    AnalyticsModule,
    AuthModule,
    ChatBlockModule,
    EmailModule,
    NotificationModule,
    ProfilePhotoModule,
    SharedReportMailModule,
  ],
  controllers: [SuggestionController, SuggestionTeamController],
  providers: [
    SuggestionService,
    SuggestionTeamService,
    SuggestionMailService,
    SuggestionEmailSweepService,
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: SUGGESTION_REPOSITORY, useClass: SupabaseSuggestionRepository },
  ],
})
export class SuggestionModule {}

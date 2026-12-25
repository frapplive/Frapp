import { Module } from '@nestjs/common';
import { ChapterService } from '../../application/services/chapter.service';
import { ChapterOnboardingService } from '../../application/services/chapter-onboarding.service';
import { ChapterController } from '../../interface/controllers/chapter.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { SupabaseChapterRepository } from '../../infrastructure/supabase/repositories/supabase-chapter.repository';
import { SupabaseRoleRepository } from '../../infrastructure/supabase/repositories/supabase-role.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import { SupabaseRoleTierRepository } from '../../infrastructure/supabase/repositories/supabase-role-tier.repository';
import { CHAPTER_GROUP_REPOSITORY } from '#domain/repositories/chapter-group.repository.interface';
import { SupabaseChapterGroupRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-group.repository';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { TENANT_SLUG_REPOSITORY } from '#domain/repositories/tenant-slug.repository.interface';
import { SupabaseTenantSlugRepository } from '../../infrastructure/supabase/repositories/supabase-tenant-slug.repository';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { CUSTOM_FIELD_REPOSITORY } from '#domain/repositories/custom-field.repository.interface';
import { CHAPTER_DIRECTORY_REPOSITORY } from '#domain/repositories/chapter-directory.repository.interface';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseCustomFieldRepository } from '../../infrastructure/supabase/repositories/supabase-custom-field.repository';
import { SupabaseChapterDirectoryRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-directory.repository';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { ActivationModule } from '../activation/activation.module';
// Exports `ChapterAuditLogService`, which `ChapterService` uses to audit
// chapter-profile saves (#486). Safe to import: `ChapterConfigModule` imports
// only `ActivationModule`, so this introduces no cycle.
import { ChapterConfigModule } from '../chapter-config/chapter-config.module';
// Exports `SchoolService`: onboarding links the founder's school (#5929).
import { SchoolModule } from '../school/school.module';
import { SupabasePlanCreditRepository } from '../../infrastructure/supabase/repositories/supabase-plan-credit.repository';
import { PLAN_CREDIT_REPOSITORY } from '#domain/repositories/plan-credit.repository.interface';
import { SupabaseCouncilChapterInviteRepository } from '../../infrastructure/supabase/repositories/supabase-council-chapter-invite.repository';
import { COUNCIL_CHAPTER_INVITE_REPOSITORY } from '#domain/repositories/council-chapter-invite.repository.interface';

@Module({
  imports: [
    AnalyticsModule,
    AuthModule,
    ActivationModule,
    ChapterConfigModule,
    SchoolModule,
  ],
  controllers: [ChapterController],
  providers: [
    AuthSyncInterceptor,
    ChapterService,
    ChapterOnboardingService,
    { provide: CHAPTER_REPOSITORY, useClass: SupabaseChapterRepository },
    { provide: PLAN_CREDIT_REPOSITORY, useClass: SupabasePlanCreditRepository },
    // A founder a council invited by email (#9071).
    {
      provide: COUNCIL_CHAPTER_INVITE_REPOSITORY,
      useClass: SupabaseCouncilChapterInviteRepository,
    },
    { provide: ROLE_REPOSITORY, useClass: SupabaseRoleRepository },
    { provide: ROLE_TIER_REPOSITORY, useClass: SupabaseRoleTierRepository },
    // Groups (#4076): RbacService reads who is in them for channel lists.
    {
      provide: CHAPTER_GROUP_REPOSITORY,
      useClass: SupabaseChapterGroupRepository,
    },
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    // `GET /v1/chapters` carries each tenant's current slug (#5918).
    {
      provide: TENANT_SLUG_REPOSITORY,
      useClass: SupabaseTenantSlugRepository,
    },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
    // Chapter creation seeds the default channels and onboarding posts the
    // welcome message, seeds custom fields and files directory requests.
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
    {
      provide: CUSTOM_FIELD_REPOSITORY,
      useClass: SupabaseCustomFieldRepository,
    },
    {
      provide: CHAPTER_DIRECTORY_REPOSITORY,
      useClass: SupabaseChapterDirectoryRepository,
    },
  ],
  exports: [
    // `BootstrapModule` reads the accessible chapters and the member view
    // from it (#4709).
    ChapterService,
    // Starting a council shares the daily ceiling on starting a chapter.
    ChapterOnboardingService,
    CHAPTER_REPOSITORY,
    ROLE_REPOSITORY,
    ROLE_TIER_REPOSITORY,
    CHAPTER_GROUP_REPOSITORY,
    MEMBER_REPOSITORY,
  ],
})
export class ChapterModule {}

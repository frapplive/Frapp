import { Module } from '@nestjs/common';
import { InterestFormModule } from '../interest-form/interest-form.module';
import { AffiliationService } from '../../application/services/affiliation/affiliation.service';
import { CouncilChapterInviteService } from '../../application/services/affiliation/council-chapter-invite.service';
import { CouncilAskService } from '../../application/services/affiliation/council-ask.service';
import { CouncilLinkNoticeService } from '../../application/services/affiliation/council-link-notice.service';
import { PnmService } from '../../application/services/pnm.service';
import { CouncilLinkNoticeSweepService } from '../../application/workers/council-link-notice-sweep.service';
import { PnmRetentionWorkerService } from '../../application/workers/pnm-retention-worker.service';
import { RecruitmentSeasonWorkerService } from '../../application/workers/recruitment-season-worker.service';
import {
  ChapterAffiliationController,
  CouncilChaptersController,
  CouncilInviteController,
} from '../../interface/controllers/affiliation.controller';
import {
  ChapterPnmController,
  CouncilRecruitmentController,
} from '../../interface/controllers/pnm.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { SupabaseAffiliationRepository } from '../../infrastructure/supabase/repositories/supabase-affiliation.repository';
import { SupabaseChapterDirectoryRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-directory.repository';
import { SupabaseChapterRepository } from '../../infrastructure/supabase/repositories/supabase-chapter.repository';
import { SupabaseCouncilChapterInviteRepository } from '../../infrastructure/supabase/repositories/supabase-council-chapter-invite.repository';
import { SupabasePnmRepository } from '../../infrastructure/supabase/repositories/supabase-pnm.repository';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import { CHAPTER_DIRECTORY_REPOSITORY } from '#domain/repositories/chapter-directory.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { COUNCIL_CHAPTER_INVITE_REPOSITORY } from '#domain/repositories/council-chapter-invite.repository.interface';
import { PNM_REPOSITORY } from '#domain/repositories/pnm.repository.interface';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { EmailModule } from '../email/email.module';
import { NotificationModule } from '../notification/notification.module';
import { RbacModule } from '../rbac/rbac.module';
// `SCHOOL_REPOSITORY`: a chapter's school links name a school.
// `InterestFormModule`: an accepted council link, or a season opening, pushes
// the chapter's interest-form PNMs up to the master list (#5977).
import { SchoolModule } from '../school/school.module';

/**
 * The school layer's third slice (#5974, `school-layer.md` § 2.4 and § 2.5):
 * a chapter's school and council links, a council's member chapters, PNM
 * records on the council's side and a chapter's, the PNM retention sweep, and
 * the seasons' opening and closing days (#8788).
 */
@Module({
  imports: [
    AnalyticsModule,
    AuthModule,
    EmailModule,
    InterestFormModule,
    NotificationModule,
    RbacModule,
    SchoolModule,
  ],
  controllers: [
    ChapterAffiliationController,
    CouncilChaptersController,
    CouncilInviteController,
    CouncilRecruitmentController,
    ChapterPnmController,
  ],
  providers: [
    AffiliationService,
    AuthSyncInterceptor,
    // Chapters that aren't on Frapp yet (#9071).
    CouncilChapterInviteService,
    // Who asked, what waits on whom, and telling them (#8916).
    CouncilAskService,
    CouncilLinkNoticeService,
    CouncilLinkNoticeSweepService,
    PnmService,
    PnmRetentionWorkerService,
    RecruitmentSeasonWorkerService,
    {
      provide: AFFILIATION_REPOSITORY,
      useClass: SupabaseAffiliationRepository,
    },
    {
      provide: CHAPTER_DIRECTORY_REPOSITORY,
      useClass: SupabaseChapterDirectoryRepository,
    },
    { provide: CHAPTER_REPOSITORY, useClass: SupabaseChapterRepository },
    {
      provide: COUNCIL_CHAPTER_INVITE_REPOSITORY,
      useClass: SupabaseCouncilChapterInviteRepository,
    },
    { provide: PNM_REPOSITORY, useClass: SupabasePnmRepository },
  ],
  // Needs you reads the asks waiting on an officer.
  exports: [CouncilAskService],
})
export class AffiliationModule {}

import { Module } from '@nestjs/common';
import { ChapterCouncilEventService } from '../../application/services/chapter-council-event.service';
import { CouncilCheckInService } from '../../application/services/council-check-in.service';
import { CouncilEventService } from '../../application/services/council-event.service';
import { CouncilOfficerService } from '../../application/services/council-officer.service';
import { CouncilReviewService } from '../../application/services/council-review.service';
import { CouncilSchoolService } from '../../application/services/council-school.service';
import { CouncilService } from '../../application/services/council.service';
import { JoinRequestService } from '../../application/services/join-request.service';
import { CouncilReviewEmailSweepService } from '../../application/workers/council-review-email-sweep.service';
import { CouncilSchoolEmailSweepService } from '../../application/workers/council-school-email-sweep.service';
import { SupabaseAffiliationRepository } from '../../infrastructure/supabase/repositories/supabase-affiliation.repository';
import { SupabaseCouncilEventRepository } from '../../infrastructure/supabase/repositories/supabase-council-event.repository';
import { SupabaseCouncilOfficerRepository } from '../../infrastructure/supabase/repositories/supabase-council-officer.repository';
import { SupabaseCouncilReviewRepository } from '../../infrastructure/supabase/repositories/supabase-council-review.repository';
import { SupabaseCouncilSchoolShareRepository } from '../../infrastructure/supabase/repositories/supabase-council-school-share.repository';
import { SupabaseJoinRequestRepository } from '../../infrastructure/supabase/repositories/supabase-join-request.repository';
import {
  CouncilController,
  CouncilReviewsController,
  CouncilsController,
  SchoolCouncilsController,
} from '../../interface/controllers/council.controller';
import {
  ChapterCouncilEventController,
  CouncilChapterSemesterController,
  CouncilCheckInController,
  CouncilEventController,
  CouncilScreenController,
} from '../../interface/controllers/council-event.controller';
import {
  ChapterCouncilOfficersController,
  CouncilOfficersController,
} from '../../interface/controllers/council-officer.controller';
import {
  CouncilSchoolSharesController,
  SchoolPagesController,
} from '../../interface/controllers/council-school.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import { COUNCIL_EVENT_REPOSITORY } from '#domain/repositories/council-event.repository.interface';
import { COUNCIL_OFFICER_REPOSITORY } from '#domain/repositories/council-officer.repository.interface';
import { COUNCIL_REVIEW_REPOSITORY } from '#domain/repositories/council-review.repository.interface';
import { COUNCIL_SCHOOL_SHARE_REPOSITORY } from '#domain/repositories/council-school-share.repository.interface';
import { JOIN_REQUEST_REPOSITORY } from '#domain/repositories/join-request.repository.interface';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { ChapterModule } from '../chapter/chapter.module';
import { EmailModule } from '../email/email.module';
import { InterestFormModule } from '../interest-form/interest-form.module';
import { InviteModule } from '../invite/invite.module';
import { MemberModule } from '../member/member.module';
import { NotificationModule } from '../notification/notification.module';
import { RbacModule } from '../rbac/rbac.module';
import { SchoolModule } from '../school/school.module';

/**
 * Councils: starting one (#5933), its own profile, the Frapp team's check
 * of it (#8756), what it shares with its school (#8827), its events and scan
 * check-in (#8909), and its chapters' officers (#8921). A council is a `chapters` row seeded through
 * `ChapterModule`'s `ChapterService`; `SchoolModule` → the founder's school
 * membership; `InterestFormModule` → an approved council's chapters push
 * their form candidates up; `MemberModule` → its officers' names and titles;
 * `InviteModule` → someone who asked to join is let in with an invite's
 * role (#8757).
 */
@Module({
  imports: [
    AnalyticsModule,
    AuthModule,
    ChapterModule,
    EmailModule,
    InterestFormModule,
    InviteModule,
    MemberModule,
    NotificationModule,
    RbacModule,
    SchoolModule,
  ],
  controllers: [
    CouncilsController,
    CouncilController,
    CouncilReviewsController,
    CouncilSchoolSharesController,
    SchoolPagesController,
    CouncilEventController,
    CouncilChapterSemesterController,
    ChapterCouncilEventController,
    CouncilScreenController,
    CouncilCheckInController,
    CouncilOfficersController,
    ChapterCouncilOfficersController,
    SchoolCouncilsController,
  ],
  providers: [
    AuthSyncInterceptor,
    CouncilService,
    CouncilReviewService,
    CouncilReviewEmailSweepService,
    CouncilSchoolService,
    CouncilSchoolEmailSweepService,
    CouncilEventService,
    ChapterCouncilEventService,
    CouncilCheckInService,
    CouncilOfficerService,
    {
      provide: COUNCIL_OFFICER_REPOSITORY,
      useClass: SupabaseCouncilOfficerRepository,
    },
    {
      provide: COUNCIL_EVENT_REPOSITORY,
      useClass: SupabaseCouncilEventRepository,
    },
    {
      provide: COUNCIL_SCHOOL_SHARE_REPOSITORY,
      useClass: SupabaseCouncilSchoolShareRepository,
    },
    JoinRequestService,
    {
      provide: JOIN_REQUEST_REPOSITORY,
      useClass: SupabaseJoinRequestRepository,
    },
    {
      provide: COUNCIL_REVIEW_REPOSITORY,
      useClass: SupabaseCouncilReviewRepository,
    },
    {
      provide: AFFILIATION_REPOSITORY,
      useClass: SupabaseAffiliationRepository,
    },
  ],
  // The bootstrap's section.
  exports: [ChapterCouncilEventService],
})
export class CouncilModule {}

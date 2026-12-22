import { Module } from '@nestjs/common';
import { CouncilReviewService } from '../../application/services/council-review.service';
import { CouncilService } from '../../application/services/council.service';
import { CouncilReviewEmailSweepService } from '../../application/workers/council-review-email-sweep.service';
import { SupabaseAffiliationRepository } from '../../infrastructure/supabase/repositories/supabase-affiliation.repository';
import { SupabaseCouncilReviewRepository } from '../../infrastructure/supabase/repositories/supabase-council-review.repository';
import {
  CouncilController,
  CouncilReviewsController,
  CouncilsController,
} from '../../interface/controllers/council.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import { COUNCIL_REVIEW_REPOSITORY } from '#domain/repositories/council-review.repository.interface';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { ChapterModule } from '../chapter/chapter.module';
import { EmailModule } from '../email/email.module';
import { InterestFormModule } from '../interest-form/interest-form.module';
import { RbacModule } from '../rbac/rbac.module';
import { SchoolModule } from '../school/school.module';

/**
 * Councils: starting one (#5933), its own profile, and the Frapp team's
 * check of it (#8756). A council is a `chapters` row seeded through
 * `ChapterModule`'s `ChapterService`; `SchoolModule` → the founder's school
 * membership; `InterestFormModule` → an approved council's chapters push
 * their form candidates up.
 */
@Module({
  imports: [
    AnalyticsModule,
    AuthModule,
    ChapterModule,
    EmailModule,
    InterestFormModule,
    RbacModule,
    SchoolModule,
  ],
  controllers: [
    CouncilsController,
    CouncilController,
    CouncilReviewsController,
  ],
  providers: [
    AuthSyncInterceptor,
    CouncilService,
    CouncilReviewService,
    CouncilReviewEmailSweepService,
    {
      provide: COUNCIL_REVIEW_REPOSITORY,
      useClass: SupabaseCouncilReviewRepository,
    },
    {
      provide: AFFILIATION_REPOSITORY,
      useClass: SupabaseAffiliationRepository,
    },
  ],
})
export class CouncilModule {}

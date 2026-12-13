import { Module } from '@nestjs/common';
import { InviteService } from '../../application/services/invite.service';
import { InviteFunnelService } from '../../application/services/invite-funnel.service';
import { InviteController } from '../../interface/controllers/invite.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { SupabaseInviteRepository } from '../../infrastructure/supabase/repositories/supabase-invite.repository';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
import { RUSH_BID_REPOSITORY } from '#domain/repositories/rush-bid.repository.interface';
import { SupabaseRushBidRepository } from '../../infrastructure/supabase/repositories/supabase-rush-bid.repository';
import { PLEDGE_CLASS_REPOSITORY } from '#domain/repositories/pledge-class.repository.interface';
import { SupabasePledgeClassRepository } from '../../infrastructure/supabase/repositories/supabase-pledge-class.repository';
import { ChapterModule } from '../chapter/chapter.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationModule } from '../notification/notification.module';
import { ActivationModule } from '../activation/activation.module';
import { EmailModule } from '../email/email.module';
// RbacModule → RbacService: the member-joined push goes to whoever can act on
// a join (#3656).
import { RbacModule } from '../rbac/rbac.module';
// AnalyticsModule → AnalyticsService: the invite card funnel (#5663).
import { AnalyticsModule } from '../analytics/analytics.module';
// SchoolModule → SCHOOL_REPOSITORY: a member's verified school address counts
// toward the join's "Already a member?" match (#5775).
import { SchoolModule } from '../school/school.module';

@Module({
  imports: [
    ChapterModule,
    AuthModule,
    NotificationModule,
    ActivationModule,
    EmailModule,
    RbacModule,
    AnalyticsModule,
    SchoolModule,
  ],
  controllers: [InviteController],
  providers: [
    InviteService,
    InviteFunnelService,
    AuthSyncInterceptor,
    { provide: INVITE_REPOSITORY, useClass: SupabaseInviteRepository },
    // A bid's seat redeemed joins the bid's class (#6561).
    { provide: RUSH_BID_REPOSITORY, useClass: SupabaseRushBidRepository },
    {
      provide: PLEDGE_CLASS_REPOSITORY,
      useClass: SupabasePledgeClassRepository,
    },
  ],
  // MemberController announces a join once the member finishes onboarding
  // (#5627). InviteCardModule serves the public card and its funnel (#6560),
  // beside the house, which this module can't import: HouseModule reaches it
  // through MemberModule.
  exports: [InviteService, InviteFunnelService],
})
export class InviteModule {}

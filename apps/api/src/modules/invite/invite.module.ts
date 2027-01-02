import { Module } from '@nestjs/common';
import { InviteService } from '../../application/services/invite.service';
import { InviteFunnelService } from '../../application/services/invite-funnel.service';
import { InviteController } from '../../interface/controllers/invite.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { SupabaseInviteRepository } from '../../infrastructure/supabase/repositories/supabase-invite.repository';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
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
// RushMarkModule → RushMarkService: an invite sent from a prospect marks them
// joined when it is redeemed.
import { RushMarkModule } from '../rush-mark/rush-mark.module';
// RoleEmailModule → RoleEmailService: someone who joins into a role that keeps
// an email is told to change its password (#6598).
import { RoleEmailModule } from '../role-email/role-email.module';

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
    RushMarkModule,
    RoleEmailModule,
  ],
  controllers: [InviteController],
  providers: [
    InviteService,
    InviteFunnelService,
    AuthSyncInterceptor,
    { provide: INVITE_REPOSITORY, useClass: SupabaseInviteRepository },
  ],
  // MemberController announces a join once the member finishes onboarding
  // (#5627). InviteCardModule serves the public card and its funnel (#6560),
  // beside the house, which this module can't import: HouseModule reaches it
  // through MemberModule.
  exports: [InviteService, InviteFunnelService],
})
export class InviteModule {}

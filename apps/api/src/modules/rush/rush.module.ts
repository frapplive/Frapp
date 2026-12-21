import { Module } from '@nestjs/common';
import { RushService } from '../../application/services/rush.service';
import { RushController } from '../../interface/controllers/rush.controller';
import { RushPipelineController } from '../../interface/controllers/rush-pipeline.controller';
import { RushPipelineService } from '../../application/services/rush-pipeline.service';
import { SupabaseRushPipelineRepository } from '../../infrastructure/supabase/repositories/supabase-rush-pipeline.repository';
import { RUSH_PIPELINE_REPOSITORY } from '#domain/repositories/rush-pipeline.repository.interface';
import { SupabaseRushCandidateRepository } from '../../infrastructure/supabase/repositories/supabase-rush-candidate.repository';
import { RUSH_CANDIDATE_REPOSITORY } from '#domain/repositories/rush-candidate.repository.interface';
import { ChatModule } from '../chat/chat.module';
import { AuthModule } from '../auth/auth.module';
import { RbacModule } from '../rbac/rbac.module';
import { ChapterModule } from '../chapter/chapter.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { RushSettingsService } from '../../application/services/rush-settings.service';
import { RushBidService } from '../../application/services/rush-bid.service';
import { RushBidController } from '../../interface/controllers/rush-bid.controller';
import { RushBidConfirmationController } from '../../interface/controllers/rush-bid-confirmation.controller';
import { SupabaseRushBidRepository } from '../../infrastructure/supabase/repositories/supabase-rush-bid.repository';
import { RUSH_BID_REPOSITORY } from '#domain/repositories/rush-bid.repository.interface';
import { InviteModule } from '../invite/invite.module';
import { EmailModule } from '../email/email.module';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { SupabasePledgeClassRepository } from '../../infrastructure/supabase/repositories/supabase-pledge-class.repository';
import { PLEDGE_CLASS_REPOSITORY } from '#domain/repositories/pledge-class.repository.interface';
import { BidService } from '../../application/services/bid.service';
import { BidWelcomeService } from '../../application/services/bid-welcome.service';
import { InterestFormCardService } from '../../application/services/interest-form-card.service';
import { BidController } from '../../interface/controllers/bid.controller';
import { RushBidNightController } from '../../interface/controllers/rush-bid-night.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { InviteCardModule } from '../invite-card/invite-card.module';

@Module({
  // ChatModule → ChatService (posts the /rush card); AuthModule → USER_REPOSITORY
  // (resolves the adder's display name embedded in the card payload).
  // ChapterModule → the role, tier and group repositories, and
  // ChannelAccessModule → who can read a channel, for the Recruitment
  // settings' new-member role, contacts Group and card channel (#5973).
  imports: [
    RbacModule,
    ChatModule,
    AuthModule,
    ChapterModule,
    ChannelAccessModule,
    // InviteModule → the accepted PNM's invite; EmailModule → the one-tap
    // confirmation email (#5973).
    InviteModule,
    EmailModule,
    // InviteCardModule → the anonymous house and the extender's card, which
    // the bid page shows as the invite card does (#6561).
    InviteCardModule,
  ],
  controllers: [
    RushController,
    RushPipelineController,
    RushBidController,
    RushBidConfirmationController,
    // A prospect's own bid and the chair's bid night (#6561).
    BidController,
    RushBidNightController,
  ],
  providers: [
    RushService,
    RushPipelineService,
    RushSettingsService,
    RushBidService,
    BidService,
    BidWelcomeService,
    InterestFormCardService,
    AuthSyncInterceptor,
    { provide: RUSH_BID_REPOSITORY, useClass: SupabaseRushBidRepository },
    // The bid's class, and the class channel it opens (#6561).
    {
      provide: PLEDGE_CLASS_REPOSITORY,
      useClass: SupabasePledgeClassRepository,
    },
    // The class channel's pinned "Your first week" (#6561).
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
    {
      provide: RUSH_PIPELINE_REPOSITORY,
      useClass: SupabaseRushPipelineRepository,
    },
    {
      provide: RUSH_CANDIDATE_REPOSITORY,
      useClass: SupabaseRushCandidateRepository,
    },
  ],
  // The interest form's card in the card channel (#5985, InterestFormModule).
  exports: [InterestFormCardService],
})
export class RushModule {}

import { Module } from '@nestjs/common';
import { RushService } from '../../application/services/rush.service';
import { RushController } from '../../interface/controllers/rush.controller';
import { RushPipelineController } from '../../interface/controllers/rush-pipeline.controller';
import { ChatModule } from '../chat/chat.module';
import { AuthModule } from '../auth/auth.module';
import { RbacModule } from '../rbac/rbac.module';
import { ChapterModule } from '../chapter/chapter.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { RushSettingsService } from '../../application/services/rush-settings.service';
import { InviteModule } from '../invite/invite.module';
import { RushBidVoteModule } from '../rush-bid-vote/rush-bid-vote.module';
import { RushBountyModule } from '../rush-bounty/rush-bounty.module';
import { RushMarkModule } from '../rush-mark/rush-mark.module';
import { RushMarkController } from '../../interface/controllers/rush-mark.controller';
import { RetiredRushController } from '../../interface/controllers/retired-rush.controller';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { RushSignupsCardService } from '../../application/services/rush-signups-card.service';
import { NotificationModule } from '../notification/notification.module';

@Module({
  // ChatModule → ChatSendService (posts the /rush card); AuthModule → USER_REPOSITORY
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
    // InviteModule → which roles the person saving the settings may invite
    // someone into.
    InviteModule,
    RushMarkModule,
    RushBidVoteModule,
    // The bounty board (#9507).
    RushBountyModule,
    // NotificationModule → the readers' time zones and the notice when the
    // card channel stops being private enough (#5985).
    NotificationModule,
  ],
  controllers: [
    RushController,
    RushPipelineController,
    RushMarkController,
    RetiredRushController,
  ],
  providers: [
    RushService,
    RushSettingsService,
    RushSignupsCardService,
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
    // The day's sign-ups card (#5985).
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
  ],
  // The interest form puts each sign-up on the day's card (#5985).
  exports: [RushSignupsCardService],
})
export class RushModule {}

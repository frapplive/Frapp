import { Module } from '@nestjs/common';
import { CHAT_NOTIFICATION_PREFERENCE_REPOSITORY } from '#domain/repositories/chat-notification-preference.repository.interface';
import { OtherChaptersService } from '../../application/services/other-chapters.service';
import { SharedConversationService } from '../../application/services/shared-conversation.service';
import { SharedRequestService } from '../../application/services/shared-request.service';
import { SupabaseChatNotificationPreferenceRepository } from '../../infrastructure/supabase/repositories/supabase-chat-notification-preference.repository';
import { OtherChaptersController } from '../../interface/controllers/other-chapters.controller';
import { SharedConversationController } from '../../interface/controllers/shared-conversation.controller';
import { AnalyticsModule } from '../analytics/analytics.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ChatBlockModule } from '../chat-block/chat-block.module';
import { NotificationModule } from '../notification/notification.module';
import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';
import { RbacModule } from '../rbac/rbac.module';

@Module({
  imports: [
    AnalyticsModule,
    ChannelAccessModule,
    ChatBlockModule,
    NotificationModule,
    ProfilePhotoModule,
    RbacModule,
  ],
  controllers: [SharedConversationController, OtherChaptersController],
  providers: [
    SharedConversationService,
    SharedRequestService,
    OtherChaptersService,
    {
      provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
      useClass: SupabaseChatNotificationPreferenceRepository,
    },
  ],
  // The bootstrap's section.
  exports: [SharedConversationService],
})
export class SharedConversationModule {}

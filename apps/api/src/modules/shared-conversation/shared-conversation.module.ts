import { Module } from '@nestjs/common';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import { CHAT_NOTIFICATION_PREFERENCE_REPOSITORY } from '#domain/repositories/chat-notification-preference.repository.interface';
import { SharedConversationService } from '../../application/services/shared-conversation.service';
import { SupabaseAffiliationRepository } from '../../infrastructure/supabase/repositories/supabase-affiliation.repository';
import { SupabaseChatNotificationPreferenceRepository } from '../../infrastructure/supabase/repositories/supabase-chat-notification-preference.repository';
import { SharedConversationController } from '../../interface/controllers/shared-conversation.controller';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';
import { RbacModule } from '../rbac/rbac.module';

@Module({
  imports: [ChannelAccessModule, ProfilePhotoModule, RbacModule],
  controllers: [SharedConversationController],
  providers: [
    SharedConversationService,
    {
      provide: AFFILIATION_REPOSITORY,
      useClass: SupabaseAffiliationRepository,
    },
    {
      provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
      useClass: SupabaseChatNotificationPreferenceRepository,
    },
  ],
})
export class SharedConversationModule {}

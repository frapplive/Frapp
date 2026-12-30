import { Module } from '@nestjs/common';
import { ChannelAccessService } from '../../application/services/channel-access.service';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseChatMuteRepository } from '../../infrastructure/supabase/repositories/supabase-chat-mute.repository';
import { SupabaseSharedConversationRepository } from '../../infrastructure/supabase/repositories/supabase-shared-conversation.repository';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { SHARED_CONVERSATION_REPOSITORY } from '#domain/repositories/shared-conversation.repository.interface';
import { ChapterModule } from '../chapter/chapter.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * Hosts the shared {@link ChannelAccessService} so the chat and poll surfaces
 * authorize through one code path. Imports `ChapterModule` (for
 * `MEMBER_REPOSITORY`) and `RbacModule` (for `RbacService`) and provides its
 * own channel and message repositories.
 *
 * The message repository is here because `assertMessageAccess` moved into this
 * service (#462) — message-level authorization is now shared by the chat hot
 * path, reminders and reports, so it resolves the message here rather than in
 * each caller.
 */
@Module({
  imports: [ChapterModule, RbacModule],
  providers: [
    ChannelAccessService,
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
    // Chat mutes (#6334): `assertChannelAccess` refuses a muted member's
    // writes in that channel.
    {
      provide: CHAT_MUTE_REPOSITORY,
      useClass: SupabaseChatMuteRepository,
    },
    // Who has a place in a conversation between chapters. Exported, because
    // whoever a check let in then reads the list, the people and the readers
    // from the same place.
    {
      provide: SHARED_CONVERSATION_REPOSITORY,
      useClass: SupabaseSharedConversationRepository,
    },
  ],
  exports: [ChannelAccessService, SHARED_CONVERSATION_REPOSITORY],
})
export class ChannelAccessModule {}

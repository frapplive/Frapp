import { Module } from '@nestjs/common';
import { ChannelAccessService } from '../../application/services/channel-access.service';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseChatMuteRepository } from '../../infrastructure/supabase/repositories/supabase-chat-mute.repository';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { ChapterModule } from '../chapter/chapter.module';
import { ChannelCacheModule } from '../channel-cache/channel-cache.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * Hosts the shared {@link ChannelAccessService} so the chat and poll surfaces
 * authorize through one code path. Imports `ChapterModule` (for
 * `MEMBER_REPOSITORY`), `RbacModule` (for `RbacService`), and
 * `ChannelCacheModule` (for `ChannelCacheService`) and provides its own
 * channel and message repositories.
 *
 * The message repository is here because `assertMessageAccess` moved into this
 * service (#462) — message-level authorization is now shared by the chat hot
 * path and the bookmark surface, so it resolves the message here rather than in
 * each caller.
 */
@Module({
  imports: [ChapterModule, RbacModule, ChannelCacheModule],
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
  ],
  exports: [ChannelAccessService],
})
export class ChannelAccessModule {}

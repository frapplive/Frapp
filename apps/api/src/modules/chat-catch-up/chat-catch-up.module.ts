import { Module } from '@nestjs/common';
import { CHAT_CATCH_UP_REPOSITORY } from '#domain/repositories/chat-catch-up.repository.interface';
import { CHAT_MEMBER_BLOCK_REPOSITORY } from '#domain/repositories/chat-moderation.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { ChatCatchUpService } from '../../application/services/chat-catch-up/chat-catch-up.service';
import { SupabaseChatCatchUpRepository } from '../../infrastructure/supabase/repositories/supabase-chat-catch-up.repository';
import { SupabaseChatMemberBlockRepository } from '../../infrastructure/supabase/repositories/supabase-chat-member-block.repository';
import { SupabaseUserRepository } from '../../infrastructure/supabase/repositories/supabase-user.repository';
import { ChatCatchUpController } from '../../interface/controllers/chat-catch-up.controller';
import { AiConsentModule } from '../ai-consent/ai-consent.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * The one reader of chat for a model (#3946, #4900): the summary of a
 * member's time away (`AwaySummaryModule`) and Ask's conversation tools read
 * channels through it. The controller is the retired one-channel route.
 */
@Module({
  imports: [AiConsentModule, ChannelAccessModule, RbacModule],
  controllers: [ChatCatchUpController],
  providers: [
    ChatCatchUpService,
    {
      provide: CHAT_CATCH_UP_REPOSITORY,
      useClass: SupabaseChatCatchUpRepository,
    },
    {
      provide: CHAT_MEMBER_BLOCK_REPOSITORY,
      useClass: SupabaseChatMemberBlockRepository,
    },
    { provide: USER_REPOSITORY, useClass: SupabaseUserRepository },
  ],
  exports: [ChatCatchUpService],
})
export class ChatCatchUpModule {}

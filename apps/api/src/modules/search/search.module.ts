import { Module } from '@nestjs/common';
import { SearchService } from '../../application/services/search.service';
import { SearchController } from '../../interface/controllers/search.controller';
// RbacModule → RbacService: search resolves channel-gating permissions through
// the same resolver as chat.
import { RbacModule } from '../rbac/rbac.module';
// ChatBlockModule → ChatBlockService: message search serves chat content to a
// named viewer, so it applies the caller's block list like the timeline does
// (#2257).
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ChatBlockModule } from '../chat-block/chat-block.module';
import { SEARCH_REPOSITORY } from '#domain/repositories/search.repository.interface';
import { SupabaseSearchRepository } from '../../infrastructure/supabase/repositories/supabase-search.repository';
import { CHAT_MESSAGE_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { SupabaseUserRepository } from '../../infrastructure/supabase/repositories/supabase-user.repository';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';

@Module({
  // ChannelAccessModule → who has a place in a conversation between chapters.
  imports: [RbacModule, ChatBlockModule, ChannelAccessModule],
  controllers: [SearchController],
  providers: [
    SearchService,
    { provide: SEARCH_REPOSITORY, useClass: SupabaseSearchRepository },
    // The caller's membership (role ids for event visibility, and whether they
    // may read any channel). Provided directly: a stateless wrapper over the
    // shared client.
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    // The names of senders from other chapters, whom no roster of the
    // caller's holds.
    { provide: USER_REPOSITORY, useClass: SupabaseUserRepository },
    // When a reply's thread began, for someone who joined such a conversation
    // late.
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
  ],
  // Ask's `search_messages` tool searches through the route's own service (#4900).
  exports: [SearchService],
})
export class SearchModule {}

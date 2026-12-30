import { Module } from '@nestjs/common';
import { ScheduledWorkModule } from '../scheduled-work/scheduled-work.module';
import { ChatTimeoutService } from '../../application/services/chat-timeout.service';
import { ChatMuteService } from '../../application/services/chat-mute.service';
import { SupabaseChatMuteRepository } from '../../infrastructure/supabase/repositories/supabase-chat-mute.repository';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import { ChatTimeoutSweepService } from '../../application/workers/chat-timeout-sweep.service';
import { ChatTimeoutController } from '../../interface/controllers/chat-timeout.controller';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { SupabaseUserRepository } from '../../infrastructure/supabase/repositories/supabase-user.repository';
// ChapterModule → MEMBER_REPOSITORY.
import { ChapterModule } from '../chapter/chapter.module';
// ChapterConfigModule → ChapterAuditLogService, which records each timeout.
import { ChapterConfigModule } from '../chapter-config/chapter-config.module';
// RbacModule → the rank context and PermissionsGuard's role lookups.
import { RbacModule } from '../rbac/rbac.module';
// NotificationModule → the push when a timeout starts, is lifted or ends.
import { NotificationModule } from '../notification/notification.module';
// ChannelAccessModule → a mute's channel, which the officer must read.
import { ChannelAccessModule } from '../channel-access/channel-access.module';

/**
 * Chat timeouts (#6006) and mutes (#6334): the routes that set and lift one, the caller's own
 * read, and the sweep that tells a member theirs is over. Enforcement lives
 * in `ChannelAccessService`, which reads the member row it already fetches.
 */
@Module({
  imports: [
    // ScheduledWorkModule → the every-minute jobs' shared "anything due?" read (#6061).
    ScheduledWorkModule,
    ChapterModule,
    ChapterConfigModule,
    RbacModule,
    NotificationModule,
    ChannelAccessModule,
  ],
  controllers: [ChatTimeoutController],
  providers: [
    ChatTimeoutService,
    ChatTimeoutSweepService,
    // Chat mutes (#6334): one channel, until unmuted.
    ChatMuteService,
    {
      provide: CHAT_MUTE_REPOSITORY,
      useClass: SupabaseChatMuteRepository,
    },
    { provide: USER_REPOSITORY, useClass: SupabaseUserRepository },
  ],
  // The bootstrap's section.
  exports: [ChatTimeoutService, ChatMuteService],
})
export class ChatTimeoutModule {}

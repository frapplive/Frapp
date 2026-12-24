import { Module } from '@nestjs/common';
import { ChatEventNamesService } from '../../application/services/chat-event-names.service';
import { SupabaseEventRepository } from '../../infrastructure/supabase/repositories/supabase-event.repository';
import { EVENT_REPOSITORY } from '#domain/repositories/event.repository.interface';
import { ChapterModule } from '../chapter/chapter.module';
import { NotificationModule } from '../notification/notification.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * Hosts {@link ChatEventNamesService}, which decides who reads an event's name
 * in a message's preview, for the three places that write one: `ChatModule`
 * (reaction notices, the channel list), `ChatPushWorkerModule` (chat pushes)
 * and `ActivityModule` (reminders). The event repository is provided here
 * rather than by importing `EventModule`, which imports `ChatModule`.
 */
@Module({
  imports: [ChapterModule, RbacModule, NotificationModule],
  providers: [
    ChatEventNamesService,
    { provide: EVENT_REPOSITORY, useClass: SupabaseEventRepository },
  ],
  exports: [ChatEventNamesService],
})
export class ChatEventNamesModule {}

import { Module } from '@nestjs/common';
import { TaskMentionService } from '../../application/services/task-mention.service';
import { TaskAudienceService } from '../../application/services/task-audience.service';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import { SupabaseTaskRepository } from '../../infrastructure/supabase/repositories/supabase-task.repository';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ChatPushWorkerService } from '../../application/workers/chat-push-worker.service';
import { ApiWakeTargetService } from '../../application/workers/api-wake-target.service';
import { SupabaseApiWakeRepository } from '../../infrastructure/supabase/repositories/supabase-api-wake.repository';
import { API_WAKE_REPOSITORY } from '#domain/repositories/api-wake.repository.interface';
import { SupabaseChatNotificationPreferenceRepository } from '../../infrastructure/supabase/repositories/supabase-chat-notification-preference.repository';
import { SupabaseChatPushDispatchRepository } from '../../infrastructure/supabase/repositories/supabase-chat-push-dispatch.repository';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import { CHAT_NOTIFICATION_PREFERENCE_REPOSITORY } from '#domain/repositories/chat-notification-preference.repository.interface';
import { CHAT_PUSH_DISPATCH_REPOSITORY } from '#domain/repositories/chat-push-dispatch.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { CHAT_THREAD_REPOSITORY } from '#domain/repositories/chat-thread.repository.interface';
import { SupabaseChatThreadRepository } from '../../infrastructure/supabase/repositories/supabase-chat-thread.repository';
import { NotificationModule } from '../notification/notification.module';
import { ChapterModule } from '../chapter/chapter.module';
import { RbacModule } from '../rbac/rbac.module';
import { ChannelCacheModule } from '../channel-cache/channel-cache.module';
import { ChatBlockModule } from '../chat-block/chat-block.module';
import { ChatEventNamesModule } from '../chat-event-names/chat-event-names.module';
import { AuthModule } from '../auth/auth.module';
import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';

/**
 * Push worker. Runs in-process on the API; the
 * `OnApplicationBootstrap` lifecycle on `ChatPushWorkerService` opens the
 * Supabase Realtime subscription on `chat_messages`. Scaling watermark for a
 * standalone split is documented in `frapp-internal/services/chat-push-worker.mdx`.
 *
 * Imports `NotificationModule` to reuse the preference-aware,
 * quiet-hours-aware Expo fanout; `ChapterModule` to access
 * `CHAPTER_REPOSITORY` (used by `remindAbout` for chapter module toggles, and
 * to name the chapters in a push between them).
 */
@Module({
  // `RbacModule` → `RbacService`, used to resolve effective permissions when
  // deciding whether a ROLE_GATED channel's message may be pushed to a member.
  // `ChannelCacheModule` → `ChannelCacheService`, shared with `ChatModule` so a
  // channel write can evict this worker's cached authorization inputs.
  // `ChatBlockModule` → `ChatBlockService`, so a recipient who has blocked the
  // sender is dropped from the push audience (#2257). Imported rather than
  // provided locally so there is one home for the block rule across the four
  // surfaces that owe it.
  // `AuthModule` → `USER_REPOSITORY`, for the sender's display name that every
  // chat push title carries (#2771).
  // `ProfilePhotoModule` → `ProfilePhotoUrlService`, for the sender's signed
  // photo a chat push carries for the phone to draw (#6024).
  imports: [
    AuthModule,
    ProfilePhotoModule,
    NotificationModule,
    ChapterModule,
    RbacModule,
    ChannelCacheModule,
    ChatBlockModule,
    // Which recipients a push names a mentioned event to (#8816).
    ChatEventNamesModule,
    // Whether a task's assignee reads the channel, for a reminder (#6485), and
    // who reads a conversation between chapters.
    ChannelAccessModule,
  ],
  providers: [
    ChatPushWorkerService,
    // A task a message mentions reminds its assignee in place of the chat
    // push (#6485): the reminder pass and the task reads it needs.
    TaskMentionService,
    TaskAudienceService,
    { provide: TASK_REPOSITORY, useClass: SupabaseTaskRepository },
    // Records this API's address so a message sent while it sleeps wakes it
    // (#6123); the push worker then catches up on boot.
    ApiWakeTargetService,
    { provide: API_WAKE_REPOSITORY, useClass: SupabaseApiWakeRepository },
    {
      provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
      useClass: SupabaseChatNotificationPreferenceRepository,
    },
    // The per-message claim that keeps a second instance from re-sending (#2846).
    {
      provide: CHAT_PUSH_DISPATCH_REPOSITORY,
      useClass: SupabaseChatPushDispatchRepository,
    },
    // The routing columns of the channel a message landed in.
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
    // When a reply's thread began, for a reader who joined part way.
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
    // Thread follows decide a thread reply's audience (#3785).
    {
      provide: CHAT_THREAD_REPOSITORY,
      useClass: SupabaseChatThreadRepository,
    },
  ],
})
export class ChatPushWorkerModule {}

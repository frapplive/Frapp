import { Module } from '@nestjs/common';
import { ScheduledWorkModule } from '../scheduled-work/scheduled-work.module';
import { TaskMentionService } from '../../application/services/task-mention.service';
import { TaskAudienceService } from '../../application/services/task-audience.service';
import { TASK_REPOSITORY } from '#domain/repositories/task.repository.interface';
import { SupabaseTaskRepository } from '../../infrastructure/supabase/repositories/supabase-task.repository';
import { AuthModule } from '../auth/auth.module';
import { ChatChannelListService } from '../../application/services/chat-channel-list.service';
import { ChatChannelService } from '../../application/services/chat-channel.service';
import { ChatConversationService } from '../../application/services/chat-conversation.service';
import { ChatMessageReadService } from '../../application/services/chat-message-read.service';
import { ChatSendService } from '../../application/services/chat-send.service';
import { ChatForwardService } from '../../application/services/chat-forward.service';
import { ChatCardService } from '../../application/services/chat-card.service';
import { ChatEditService } from '../../application/services/chat-edit.service';
import { ChatMarkService } from '../../application/services/chat-mark.service';
import { ChatReadStateService } from '../../application/services/chat-read-state.service';
import { ChatChannelOpenService } from '../../application/services/chat-channel-open.service';
import { ChatAttachmentService } from '../../application/services/chat-attachment.service';
import { ChatLinkPreviewService } from '../../application/services/chat-link-preview.service';
import { LinkPreviewSweepService } from '../../application/workers/link-preview-sweep.service';
import { SupabaseChatLinkPreviewRepository } from '../../infrastructure/supabase/repositories/supabase-chat-link-preview.repository';
import { HttpsLinkTitleFetcher } from '../../infrastructure/link-title/https-link-title.fetcher';
import { CHAT_LINK_PREVIEW_REPOSITORY } from '#domain/repositories/chat-link-preview.repository.interface';
import { LINK_PREVIEW_FETCHER } from '#domain/adapters/link-preview.interface';
import { ChatNotificationPreferenceService } from '../../application/services/chat-notification-preference.service';
import { ChannelAccessListService } from '../../application/services/channel-access-list.service';
import { ChatCategoryService } from '../../application/services/chat-category.service';
import { ChatReactionService } from '../../application/services/chat-reaction.service';
import { ChatReactionNotifyService } from '../../application/services/chat-reaction-notify.service';
import { CHAT_REACTION_PUSH_REPOSITORY } from '#domain/repositories/chat-reaction-push.repository.interface';
import { SupabaseChatReactionPushRepository } from '../../infrastructure/supabase/repositories/supabase-chat-reaction-push.repository';
import { ChatReportService } from '../../application/services/chat-report.service';
import { ChatSidebarService } from '../../application/services/chat-sidebar.service';
import { ChatThreadService } from '../../application/services/chat-thread.service';
import { ChatImportantService } from '../../application/services/chat-important.service';
import { ChatImportantController } from '../../interface/controllers/chat-important.controller';
import { SupabaseChatImportantSeenRepository } from '../../infrastructure/supabase/repositories/supabase-chat-important-seen.repository';
import { CHAT_IMPORTANT_SEEN_REPOSITORY } from '#domain/repositories/chat-important.repository.interface';
import { ChatThreadController } from '../../interface/controllers/chat-thread.controller';
import { MemberThreadController } from '../../interface/controllers/member-thread.controller';
import { SupabaseChatThreadRepository } from '../../infrastructure/supabase/repositories/supabase-chat-thread.repository';
import { CHAT_THREAD_REPOSITORY } from '#domain/repositories/chat-thread.repository.interface';
import { ChatController } from '../../interface/controllers/chat.controller';
import { ChatFormController } from '../../interface/controllers/chat-form.controller';
import { ChatFormService } from '../../application/services/chat-form.service';
import { ChatFindTimeService } from '../../application/services/chat-find-time.service';
import { SupabaseEventRepository } from '../../infrastructure/supabase/repositories/supabase-event.repository';
import { EVENT_REPOSITORY } from '#domain/repositories/event.repository.interface';
import { SupabaseChatFormResponseRepository } from '../../infrastructure/supabase/repositories/supabase-chat-form-response.repository';
import { CHAT_FORM_RESPONSE_REPOSITORY } from '#domain/repositories/chat-form-response.repository.interface';
import { GifController } from '../../interface/controllers/gif.controller';
import { GifService } from '../../application/services/gif.service';
import { GIF_FAVORITE_REPOSITORY } from '#domain/repositories/gif-favorite.repository.interface';
import { SupabaseGifFavoriteRepository } from '../../infrastructure/supabase/repositories/supabase-gif-favorite.repository';
import { KlipyGifSearch } from '../../infrastructure/gifs/klipy-gif-search';
import { GIF_SEARCH } from '#domain/adapters/gif-search.interface';
import { ChatBackgroundController } from '../../interface/controllers/chat-background.controller';
import { ChatOrderController } from '../../interface/controllers/chat-order.controller';
import { ChatChannelOrderService } from '../../application/services/chat-channel-order.service';
import { ChatBackgroundService } from '../../application/services/chat-background.service';
import { ChatBookmarkController } from '../../interface/controllers/chat-bookmark.controller';
import { ChatBlockController } from '../../interface/controllers/chat-block.controller';
import { ChatReportController } from '../../interface/controllers/chat-report.controller';
import { ChatSidebarController } from '../../interface/controllers/chat-sidebar.controller';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatCategoryRepository } from '../../infrastructure/supabase/repositories/supabase-chat-category.repository';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseChatMessageActionRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message-action.repository';
import { SupabaseChatMessageAttachmentRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message-attachment.repository';
import { SupabaseReadReceiptRepository } from '../../infrastructure/supabase/repositories/supabase-read-receipt.repository';
import { SupabaseChatMessageReportRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message-report.repository';
import { SupabaseChatSidebarRepository } from '../../infrastructure/supabase/repositories/supabase-chat-sidebar.repository';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_CATEGORY_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
  CHAT_MESSAGE_ACTION_REPOSITORY,
  CHAT_MESSAGE_ATTACHMENT_REPOSITORY,
  CHANNEL_READ_RECEIPT_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { CHAT_MESSAGE_REPORT_REPOSITORY } from '#domain/repositories/chat-moderation.repository.interface';
import { CHAT_SIDEBAR_REPOSITORY } from '#domain/repositories/chat-sidebar.repository.interface';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
import { NotificationModule } from '../notification/notification.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { RbacModule } from '../rbac/rbac.module';
import { ActivationModule } from '../activation/activation.module';
import { ChapterModule } from '../chapter/chapter.module';
import { SupabaseChatNotificationPreferenceRepository } from '../../infrastructure/supabase/repositories/supabase-chat-notification-preference.repository';
import { PHOTO_ALBUM_REPOSITORY } from '#domain/repositories/photo-album.repository.interface';
import { SupabasePhotoAlbumRepository } from '../../infrastructure/supabase/repositories/supabase-photo-album.repository';
import { CHAT_NOTIFICATION_PREFERENCE_REPOSITORY } from '#domain/repositories/chat-notification-preference.repository.interface';
import { ChatMentionService } from '../../application/services/chat-mention.service';
import { ChapterPresenceReader } from '../../application/services/chapter-presence-reader.service';
import { ChannelCacheModule } from '../channel-cache/channel-cache.module';
import { ChatBlockModule } from '../chat-block/chat-block.module';
import { ChatEventNamesModule } from '../chat-event-names/chat-event-names.module';
import { ChatScheduledMessageController } from '../../interface/controllers/chat-scheduled-message.controller';
import { ChatScheduledMessageService } from '../../application/services/chat-scheduled-message.service';
import { ChatScheduledMessageSweepService } from '../../application/workers/chat-scheduled-message-sweep.service';
import { SupabaseChatScheduledMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-scheduled-message.repository';
import { CHAT_SCHEDULED_MESSAGE_REPOSITORY } from '#domain/repositories/chat-scheduled-message.repository.interface';

@Module({
  // RbacModule → RbacService, which the delete-message route uses to resolve
  // `channels:manage` for the spec'd moderation path.
  // ChapterModule → MEMBER_REPOSITORY, needed by `sendMessage`'s server-side
  // `@`-mention resolution, which walks the chapter roster to turn an
  // `@`-token into a `users.id`.
  // `ChannelAccessModule` is not a substitute: it exports only its service.
  // `ChannelCacheModule` → `ChannelCacheService`, so `updateChannel` can evict
  // the push worker's cached authorization inputs on write (#988) — imported
  // rather than `ChatPushWorkerModule` itself for the same reason
  // the preference repository is provided directly below: that
  // module's `OnApplicationBootstrap` opens a Realtime subscription, which has
  // no business starting up for a request-path module.
  // `ChatBlockModule` → `ChatBlockService` and the block repository. Imported
  // rather than provided here because four modules consume the same rule — see
  // that module's docblock — and a second provider would be a second instance
  // of a safety boundary.
  imports: [
    // The every-minute jobs' shared "anything due?" read (#6061).
    ScheduledWorkModule,
    NotificationModule,
    ChannelAccessModule,
    RbacModule,
    ActivationModule,
    ChapterModule,
    ChannelCacheModule,
    ChatBlockModule,
    // Which readers a preview names a mentioned event to (#8816).
    ChatEventNamesModule,
    // `USER_REPOSITORY`: a forward's copy names the original's author (#4864).
    AuthModule,
  ],
  controllers: [
    ChatController,
    // A member's own answers to a form card (#3926 step 3).
    ChatFormController,
    // Retired routes, kept only for the mobile builds already in the stores.
    ChatBookmarkController,
    // Report and block (#2257) live beside chat rather than in a module of
    // their own: both need `ChannelAccessService` and `MEMBER_REPOSITORY`,
    // which this module already imports, and `ChatMessageReadService.getMessages`
    // injects `ChatBlockService` to mask what it serves.
    ChatReportController,
    ChatBlockController,
    // A member's own sidebar arrangement (#2877), at its own root for the
    // reason its docblock gives.
    ChatSidebarController,
    ChatThreadController,
    MemberThreadController,
    // Chat backgrounds (#3973), at their own root for the same reason.
    ChatBackgroundController,
    ChatOrderController,
    // The Important strip (#4186), at its own root too.
    ChatImportantController,
    // GIF search for the composer's picker (#4631).
    GifController,
    // A member's own scheduled messages (#4956).
    ChatScheduledMessageController,
  ],
  providers: [
    ChatChannelOpenService,
    // Provided directly rather than by importing `ChatPushWorkerModule`, which
    // would pull the worker's Realtime subscription lifecycle into the request
    // path for a stateless query helper. The class is the single home for
    // `chat_notification_preferences` reads and writes; a second repository for
    // the same table would be two places for one table's queries to drift.
    {
      provide: CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
      useClass: SupabaseChatNotificationPreferenceRepository,
    },
    ChatChannelListService,
    ChatChannelService,
    ChatConversationService,
    ChatMessageReadService,
    ChatSendService,
    ChatForwardService,
    ChatCardService,
    ChatEditService,
    ChatMarkService,
    ChatReadStateService,
    // Scheduled messages (#4956): the send goes through `ChatSendService`, so the
    // service and its minute sweep live beside it.
    ChatScheduledMessageService,
    ChatScheduledMessageSweepService,
    {
      provide: CHAT_SCHEDULED_MESSAGE_REPOSITORY,
      useClass: SupabaseChatScheduledMessageRepository,
    },
    // `@`-mention resolution and the picker's roles (2026-11-06).
    ChatMentionService,
    ChapterPresenceReader,
    // The chat buckets' objects, and a
    // member's own notification levels. Neither touches the send hot path's
    // ordering; `ChatSendService.sendMessage` calls into the first.
    ChatAttachmentService,
    ChatNotificationPreferenceService,
    // Link preview cards (#4806): the sender's remove and the image URLs,
    // and the sweep that reads each posted page through the guarded fetcher
    // the link title read uses. The fetcher is built by a factory, since a
    // spec passes its own DNS and request in place of the network.
    ChatLinkPreviewService,
    LinkPreviewSweepService,
    {
      provide: CHAT_LINK_PREVIEW_REPOSITORY,
      useClass: SupabaseChatLinkPreviewRepository,
    },
    {
      provide: LINK_PREVIEW_FETCHER,
      useFactory: () => new HttpsLinkTitleFetcher(),
    },
    // Channel categories, and reactions/actions on a message.
    // Neither is on the send path; both are called only by `ChatController`.
    ChatCategoryService,
    // Who can see and post in each channel (#3722): the lists' checks and
    // the editor's options.
    ChannelAccessListService,
    // The chapter's channel and category order (owner, 2026-11-11).
    ChatChannelOrderService,
    ChatReactionService,
    // Reaction notifications to a message's author (#7559).
    ChatReactionNotifyService,
    {
      provide: CHAT_REACTION_PUSH_REPOSITORY,
      useClass: SupabaseChatReactionPushRepository,
    },
    // Form cards' private answers (#3926 step 3).
    ChatFormService,
    // Find a time (#6335): linking the event its organizer made to the card.
    // The event repository is provided here for that one read, as the
    // attendance and link modules provide it for theirs.
    ChatFindTimeService,
    { provide: EVENT_REPOSITORY, useClass: SupabaseEventRepository },
    {
      provide: CHAT_FORM_RESPONSE_REPOSITORY,
      useClass: SupabaseChatFormResponseRepository,
    },
    // Member-side moderation (#2257). A service of its own: it shares the
    // authorization seam with the chat hot path and nothing else.
    // `ChatBlockService` is NOT provided here: it comes from `ChatBlockModule`
    // above, so the push worker and search resolve the same instance of the
    // same rule.
    ChatReportService,
    // Sidebar arrangement (#2877): shares the channel-access seam and the
    // category repository, nothing of the chat hot path.
    ChatSidebarService,
    ChatThreadService,
    {
      provide: CHAT_THREAD_REPOSITORY,
      useClass: SupabaseChatThreadRepository,
    },
    // Chat backgrounds (#3973): the chapter default and channel overrides.
    ChatBackgroundService,
    // GIFs (#4631): the picker's search, and the check a GIF message's URL
    // passes on send. KLIPY behind the port; unset key, the picker is hidden.
    GifService,
    {
      provide: GIF_FAVORITE_REPOSITORY,
      useClass: SupabaseGifFavoriteRepository,
    },
    {
      provide: GIF_SEARCH,
      useFactory: () =>
        new KlipyGifSearch(process.env.KLIPY_API_KEY?.trim() || null),
    },
    // The Important strip (#4186): what a member has seen.
    ChatImportantService,
    {
      provide: CHAT_IMPORTANT_SEEN_REPOSITORY,
      useClass: SupabaseChatImportantSeenRepository,
    },
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
    {
      provide: CHAT_CATEGORY_REPOSITORY,
      useClass: SupabaseChatCategoryRepository,
    },
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
    {
      provide: CHAT_MESSAGE_ACTION_REPOSITORY,
      useClass: SupabaseChatMessageActionRepository,
    },
    {
      provide: CHAT_MESSAGE_ATTACHMENT_REPOSITORY,
      useClass: SupabaseChatMessageAttachmentRepository,
    },
    {
      provide: CHANNEL_READ_RECEIPT_REPOSITORY,
      useClass: SupabaseReadReceiptRepository,
    },
    // The album each channel keeps, for the channel list.
    { provide: PHOTO_ALBUM_REPOSITORY, useClass: SupabasePhotoAlbumRepository },
    {
      provide: CHAT_MESSAGE_REPORT_REPOSITORY,
      useClass: SupabaseChatMessageReportRepository,
    },
    {
      provide: CHAT_SIDEBAR_REPOSITORY,
      useClass: SupabaseChatSidebarRepository,
    },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
    // A task mentioned in a message reminds its assignee, and each reader's
    // chip names it only to someone who may read it (#6485). Here rather than
    // in TaskModule, which imports this module: the send it follows is here.
    TaskMentionService,
    TaskAudienceService,
    { provide: TASK_REPOSITORY, useClass: SupabaseTaskRepository },
  ],
  // ChatReportService for `ScheduledJobsModule`'s hourly sweep of report
  // evidence whose release did not finish (#2481).
  // The chat services `BootstrapModule` reads the first screen from
  // (#4709).
  exports: [
    ChatChannelListService,
    ChatChannelService,
    ChatConversationService,
    ChatSendService,
    ChatCardService,
    ChatReportService,
    ChatCategoryService,
    ChatNotificationPreferenceService,
    ChatSidebarService,
    ChatMentionService,
    GifService,
    ChatBackgroundService,
    // The task chip's read, `GET /v1/tasks/mentions` (TaskModule, #6485).
    TaskMentionService,
    // Member removal and account deletion discard the uploads of the
    // scheduled messages their cascades take (#5017).
    ChatAttachmentService,
  ],
})
export class ChatModule {}

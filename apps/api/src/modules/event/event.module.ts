import { Module } from '@nestjs/common';
import { EventService } from '../../application/services/event.service';
import { EventSeriesService } from '../../application/services/event-series.service';
import { EventChannelService } from '../../application/services/event-channel.service';
import { EventAnnouncementService } from '../../application/services/event-announcement.service';
import { EventController } from '../../interface/controllers/event.controller';
import { EventTypeService } from '../../application/services/event-type.service';
import { EventTypeController } from '../../interface/controllers/event-type.controller';
import { SupabaseEventTypeRepository } from '../../infrastructure/supabase/repositories/supabase-event-type.repository';
import { EVENT_TYPE_REPOSITORY } from '#domain/repositories/event-type.repository.interface';
import { SupabaseAttendanceRepository } from '../../infrastructure/supabase/repositories/supabase-attendance.repository';
import { SupabaseEventRepository } from '../../infrastructure/supabase/repositories/supabase-event.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { ATTENDANCE_REPOSITORY } from '#domain/repositories/attendance.repository.interface';
import { EVENT_REPOSITORY } from '#domain/repositories/event.repository.interface';
import { EVENT_CHECK_IN_SCREEN_REPOSITORY } from '#domain/repositories/event-check-in-screen.repository.interface';
import { SupabaseEventCheckInScreenRepository } from '../../infrastructure/supabase/repositories/supabase-event-check-in-screen.repository';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { FrappLinkCheckModule } from '../frapp-link/frapp-link-check.module';
import { NotificationModule } from '../notification/notification.module';
import { ChatModule } from '../chat/chat.module';
import { AuthModule } from '../auth/auth.module';
import { RbacModule } from '../rbac/rbac.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { FindTimeEndingService } from '../../application/services/find-time-ending.service';
import { SupabaseChapterRepository } from '../../infrastructure/supabase/repositories/supabase-chapter.repository';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseChatMessageActionRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message-action.repository';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_ACTION_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';

@Module({
  imports: [
    NotificationModule,
    ChatModule,
    AuthModule,
    RbacModule,
    // Who in a conversation an event leaves out (#8279).
    ChannelAccessModule,
    // An event's attachments must be the chapter's own records (#4934).
    FrappLinkCheckModule,
    // Each Find a time that ends is counted (#9181).
    AnalyticsModule,
  ],
  controllers: [EventController, EventTypeController],
  providers: [
    EventService,
    EventSeriesService,
    EventAnnouncementService,
    // A channel's next meeting, and adding to its agenda from chat (#7689).
    EventChannelService,
    EventTypeService,
    // Making the event a Find a time card decided on (#9181), with the
    // chapter and chat repositories it reads bound locally, as below.
    FindTimeEndingService,
    { provide: CHAPTER_REPOSITORY, useClass: SupabaseChapterRepository },
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
    {
      provide: CHAT_MESSAGE_ACTION_REPOSITORY,
      useClass: SupabaseChatMessageActionRepository,
    },
    { provide: EVENT_TYPE_REPOSITORY, useClass: SupabaseEventTypeRepository },
    { provide: EVENT_REPOSITORY, useClass: SupabaseEventRepository },
    // Bound locally rather than importing ChapterModule (its exporter) — same
    // choice AttendanceModule makes for the same repository, to avoid pulling
    // in ChapterModule's own import graph just for one lightweight token.
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    // Read-only here too: whether an event has given study hours (#8758).
    { provide: ATTENDANCE_REPOSITORY, useClass: SupabaseAttendanceRepository },
    // Read-only here, for the event read's `check_in_needs_code` (#4808);
    // AttendanceModule owns the screens' writes. Bound locally for the same
    // reason as the member repository above.
    {
      provide: EVENT_CHECK_IN_SCREEN_REPOSITORY,
      useClass: SupabaseEventCheckInScreenRepository,
    },
  ],
  // EventTypeService: Ask's proposed events copy a matching type (#5148).
  // FindTimeEndingService: the five-minute sweep (`ScheduledJobsModule`).
  exports: [
    EventService,
    EventTypeService,
    EventChannelService,
    FindTimeEndingService,
  ],
})
export class EventModule {}

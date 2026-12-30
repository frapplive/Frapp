import { Module } from '@nestjs/common';
import { ScheduledWorkModule } from '../scheduled-work/scheduled-work.module';
import { ActivityCardController } from '../../interface/controllers/activity-card.controller';
import { MemberNudgeController } from '../../interface/controllers/member-nudge.controller';
import { ActivityLayoutController } from '../../interface/controllers/activity-layout.controller';
import { MeetingModule } from '../meeting/meeting.module';
import { ActivityMinutesService } from '../../application/services/activity-minutes.service';
import { ActivityService } from '../../application/services/activity.service';
import { ActivityLinkService } from '../../application/services/activity-link.service';
import { ActivityNeedsYouService } from '../../application/services/activity-needs-you.service';
import { ActivityStandingService } from '../../application/services/activity-standing.service';
import { ActivityRecapService } from '../../application/services/activity-recap.service';
import { SupabaseChatMessageLinkRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message-link.repository';
import { CHAT_MESSAGE_LINK_REPOSITORY } from '#domain/repositories/chat-message-link.repository.interface';
import { SupabaseActivityItemReadRepository } from '../../infrastructure/supabase/repositories/supabase-activity-item-read.repository';
import { ACTIVITY_ITEM_READ_REPOSITORY } from '#domain/repositories/activity-item-read.repository.interface';
import { ActivityController } from '../../interface/controllers/activity.controller';
import { ChatReminderController } from '../../interface/controllers/chat-reminder.controller';
import { ChatReminderService } from '../../application/services/chat-reminder.service';
import { ChatReminderSweepService } from '../../application/workers/chat-reminder-sweep.service';
import { ActivityRecapPushService } from '../../application/workers/activity-recap-push.service';
import { SupabaseActivityRecapPushRepository } from '../../infrastructure/supabase/repositories/supabase-activity-recap-push.repository';
import { ACTIVITY_RECAP_PUSH_REPOSITORY } from '#domain/repositories/activity-recap-push.repository.interface';
import { SupabaseChapterRepository } from '../../infrastructure/supabase/repositories/supabase-chapter.repository';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { SupabaseChatMessageReminderRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message-reminder.repository';
import { CHAT_MESSAGE_REMINDER_REPOSITORY } from '#domain/repositories/chat-message-reminder.repository.interface';
import { NotificationModule } from '../notification/notification.module';
import { AiConsentModule } from '../ai-consent/ai-consent.module';
import { MemberNudgeRetentionService } from '../../application/workers/member-nudge-retention.service';
import { SupabaseMemberNudgeRepository } from '../../infrastructure/supabase/repositories/supabase-member-nudge.repository';
import { MEMBER_NUDGE_REPOSITORY } from '#domain/repositories/member-nudge.repository.interface';
import { LinkTitleSweepService } from '../../application/workers/link-title-sweep.service';
import { HttpsLinkTitleFetcher } from '../../infrastructure/link-title/https-link-title.fetcher';
import { LINK_TITLE_FETCHER } from '#domain/adapters/link-title.interface';
import { SupabaseChatMessageRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message.repository';
import { SupabaseChatMessageActionRepository } from '../../infrastructure/supabase/repositories/supabase-chat-message-action.repository';
import { SupabaseAttendanceRepository } from '../../infrastructure/supabase/repositories/supabase-attendance.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { ATTENDANCE_REPOSITORY } from '#domain/repositories/attendance.repository.interface';
import { EVENT_EXCUSE_REPOSITORY } from '#domain/repositories/event-excuse.repository.interface';
import { SupabaseEventExcuseRepository } from '../../infrastructure/supabase/repositories/supabase-event-excuse.repository';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import {
  CHAT_MESSAGE_ACTION_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import { SupabaseAffiliationRepository } from '../../infrastructure/supabase/repositories/supabase-affiliation.repository';
import { COUNCIL_OFFICER_REPOSITORY } from '#domain/repositories/council-officer.repository.interface';
import { SupabaseCouncilOfficerRepository } from '../../infrastructure/supabase/repositories/supabase-council-officer.repository';
import { AffiliationModule } from '../affiliation/affiliation.module';
import { AuthModule } from '../auth/auth.module';
import { ChatBlockModule } from '../chat-block/chat-block.module';
import { ChatEventNamesModule } from '../chat-event-names/chat-event-names.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ChatModule } from '../chat/chat.module';
import { EventModule } from '../event/event.module';
import { GoalsModule } from '../goals/goals.module';
import { PointsModule } from '../points/points.module';
import { RbacModule } from '../rbac/rbac.module';
import { RushBidVoteModule } from '../rush-bid-vote/rush-bid-vote.module';
import { ServiceEntryModule } from '../service-entry/service-entry.module';
import { StudyModule } from '../study/study.module';
import { TaskModule } from '../task/task.module';

@Module({
  // One import per module this page reads through, so every section stays
  // behind the service that owns its rule (repositories are provided below).
  // `ChatModule` → `ChatChannelListService`, the access rule for polls; `ChatBlockModule` → the one
  // `ChatBlockService` instance every chat read masks with; `AuthModule` →
  // `USER_REPOSITORY`, for the names on task and hours rows.
  imports: [
    // The every-minute jobs' shared "anything due?" read (#6061).
    ScheduledWorkModule,
    // Council invites and requests to join in Needs you (#8875, #8916).
    AffiliationModule,
    TaskModule,
    ServiceEntryModule,
    EventModule,
    ChatModule,
    ChatBlockModule,
    // The names a reminder's message gives the events its reader may see.
    ChatEventNamesModule,
    // `ChannelAccessService`, for the read check behind a member's Done or Hide.
    ChannelAccessModule,
    RbacModule,
    AuthModule,
    // The standing (`GET /v1/activity/standing`): the semester's points and
    // board, and the member's own study hours.
    PointsModule,
    StudyModule,
    // Each member's goal on points and service (#1062).
    GoalsModule,
    NotificationModule,
    // To do's minutes rows (#5949).
    MeetingModule,
    // The running vote on bids in Needs you (#7674).
    RushBidVoteModule,
    // A No on the AI sheet clears the words left on old nudge cards.
    AiConsentModule,
  ],
  controllers: [
    ActivityController,
    ChatReminderController,
    // Retired routes, kept only for the mobile builds already in the stores:
    // each answers empty and keeps nothing (Paul, 2026-12-18).
    ActivityCardController,
    ActivityLayoutController,
    MemberNudgeController,
  ],
  providers: [
    ActivityService,
    // What waits on the caller in chat, for Channels (#8301).
    ActivityNeedsYouService,
    // The jobs its council looks for (#8921).
    {
      provide: COUNCIL_OFFICER_REPOSITORY,
      useClass: SupabaseCouncilOfficerRepository,
    },
    {
      provide: AFFILIATION_REPOSITORY,
      useClass: SupabaseAffiliationRepository,
    },
    // To do's minutes rows (#5949), read through `MeetingService` in one
    // round trip (#6061 step 2).
    ActivityMinutesService,
    ActivityLinkService,
    ActivityStandingService,
    // Last week's recap (`GET /v1/activity/recap`, #4983).
    ActivityRecapService,
    // And its weekly push (#4985): the hourly sweep, its once-a-week claims,
    // and the chapter list it walks.
    ActivityRecapPushService,
    {
      provide: ACTIVITY_RECAP_PUSH_REPOSITORY,
      useClass: SupabaseActivityRecapPushRepository,
    },
    { provide: CHAPTER_REPOSITORY, useClass: SupabaseChapterRepository },
    // Member nudges are out (2026-12-18), but the words the AI wrote on cards
    // that were showing are still cleared: hourly, and on a No on the AI
    // sheet (`spec/behavior/ai.md` § Nudges).
    MemberNudgeRetentionService,
    {
      provide: MEMBER_NUDGE_REPOSITORY,
      useClass: SupabaseMemberNudgeRepository,
    },
    // Links on Activity (#3897): this module is the table's only reader. The
    // database's triggers on `chat_messages` write its rows; the title sweep
    // below writes only their page titles.
    {
      provide: CHAT_MESSAGE_LINK_REPOSITORY,
      useClass: SupabaseChatMessageLinkRepository,
    },
    // Link titles (#4187): the background sweep that reads each link's page
    // title, through the one guarded fetcher in the API that opens a
    // URL a member posted. Built by a factory, since a spec passes its own
    // DNS and request in place of the network.
    LinkTitleSweepService,
    // "Remind me about this" (#4957): its routes, its Activity section and
    // the minute sweep that sends its pushes.
    ChatReminderService,
    ChatReminderSweepService,
    {
      provide: CHAT_MESSAGE_REMINDER_REPOSITORY,
      useClass: SupabaseChatMessageReminderRepository,
    },
    {
      provide: LINK_TITLE_FETCHER,
      useFactory: () => new HttpsLinkTitleFetcher(),
    },
    // Which items each member opened, for unread dots (#4173). This module
    // is the table's only reader and writer.
    {
      provide: ACTIVITY_ITEM_READ_REPOSITORY,
      useClass: SupabaseActivityItemReadRepository,
    },
    // The two chat repositories are provided here, as `ChannelAccessModule`
    // does, rather than exported from `ChatModule`: they are stateless query
    // classes, and `ChatModule` exports services only.
    {
      provide: CHAT_MESSAGE_REPOSITORY,
      useClass: SupabaseChatMessageRepository,
    },
    {
      provide: CHAT_MESSAGE_ACTION_REPOSITORY,
      useClass: SupabaseChatMessageActionRepository,
    },
    // The member's role ids (their own answer to each event) and their
    // attendance rows, read directly: the event list has already settled
    // which events they may see.
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: ATTENDANCE_REPOSITORY, useClass: SupabaseAttendanceRepository },
    // Read-only here: a pending excuse keeps a required event from reading as
    // a miss in the standing and its list. AttendanceModule owns the writes.
    {
      provide: EVENT_EXCUSE_REPOSITORY,
      useClass: SupabaseEventExcuseRepository,
    },
  ],
  // For Frapp Intelligence's standing tools (#4901), which read the standing as `GET
  // /v1/activity/standing` does.
  // `ActivityService` and `ActivityNeedsYouService`: the bootstrap's sections.
  exports: [ActivityStandingService, ActivityService, ActivityNeedsYouService],
})
export class ActivityModule {}

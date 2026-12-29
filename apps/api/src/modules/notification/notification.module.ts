import { Module } from '@nestjs/common';
import { NotificationService } from '../../application/services/notification.service';
import { NotificationActionService } from '../../application/services/notification-action.service';
import { NotificationController } from '../../interface/controllers/notification.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { SupabaseNotificationRepository } from '../../infrastructure/supabase/repositories/supabase-notification.repository';
import { SupabasePushTokenRepository } from '../../infrastructure/supabase/repositories/supabase-push-token.repository';
import { SupabasePushReceiptTicketRepository } from '../../infrastructure/supabase/repositories/supabase-push-receipt-ticket.repository';
import { SupabaseNotificationPreferenceRepository } from '../../infrastructure/supabase/repositories/supabase-notification-preference.repository';
import { SupabaseUserSettingsRepository } from '../../infrastructure/supabase/repositories/supabase-user-settings.repository';
import {
  NOTIFICATION_REPOSITORY,
  PUSH_TOKEN_REPOSITORY,
  PUSH_RECEIPT_TICKET_REPOSITORY,
  NOTIFICATION_PREFERENCE_REPOSITORY,
  USER_SETTINGS_REPOSITORY,
} from '#domain/repositories/notification.repository.interface';
import { NOTIFICATION_PROVIDER } from '#domain/adapters/notification.interface';
import { ExpoPushProvider } from '../../infrastructure/notifications/expo-push.provider';
import { SupabaseServiceEntryRepository } from '../../infrastructure/supabase/repositories/supabase-service-entry.repository';
import { SupabaseEventExcuseRepository } from '../../infrastructure/supabase/repositories/supabase-event-excuse.repository';
import { SupabaseAttendanceRepository } from '../../infrastructure/supabase/repositories/supabase-attendance.repository';
import { SERVICE_ENTRY_REPOSITORY } from '#domain/repositories/service-entry.repository.interface';
import { EVENT_EXCUSE_REPOSITORY } from '#domain/repositories/event-excuse.repository.interface';
import { ATTENDANCE_REPOSITORY } from '#domain/repositories/attendance.repository.interface';
import { AuthModule } from '../auth/auth.module';
import { ChapterModule } from '../chapter/chapter.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ChatBlockModule } from '../chat-block/chat-block.module';

@Module({
  // `ChatBlockModule` → `ChatBlockService`: the in-app list withholds the chat
  // rows of a member the caller has blocked (#2715).
  // `ChannelAccessModule` → who has a place in a conversation between chapters.
  imports: [AuthModule, ChapterModule, ChannelAccessModule, ChatBlockModule],
  controllers: [NotificationController],
  providers: [
    AuthSyncInterceptor,
    NotificationService,
    {
      provide: NOTIFICATION_REPOSITORY,
      useClass: SupabaseNotificationRepository,
    },
    { provide: PUSH_TOKEN_REPOSITORY, useClass: SupabasePushTokenRepository },
    {
      provide: PUSH_RECEIPT_TICKET_REPOSITORY,
      useClass: SupabasePushReceiptTicketRepository,
    },
    {
      provide: NOTIFICATION_PREFERENCE_REPOSITORY,
      useClass: SupabaseNotificationPreferenceRepository,
    },
    {
      provide: USER_SETTINGS_REPOSITORY,
      useClass: SupabaseUserSettingsRepository,
    },
    { provide: NOTIFICATION_PROVIDER, useClass: ExpoPushProvider },
    // What a row asks its reader to answer is read from the entry or the
    // excuse itself (`NotificationActionService`). The repositories are
    // provided here, not imported with their modules: both of those modules
    // import this one to send notifications.
    NotificationActionService,
    {
      provide: SERVICE_ENTRY_REPOSITORY,
      useClass: SupabaseServiceEntryRepository,
    },
    {
      provide: EVENT_EXCUSE_REPOSITORY,
      useClass: SupabaseEventExcuseRepository,
    },
    { provide: ATTENDANCE_REPOSITORY, useClass: SupabaseAttendanceRepository },
  ],
  // `BootstrapService` serves the same list as the route.
  exports: [NotificationService, NotificationActionService],
})
export class NotificationModule {}

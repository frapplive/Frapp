import { Module } from '@nestjs/common';
import { AiConnectionService } from '../../application/services/connected-app/ai-connection.service';
import { ConnectedAppService } from '../../application/services/connected-app/connected-app.service';
import { EventAppTool } from '../../application/services/connected-app/tools/event.tool';
import { MinutesAppTool } from '../../application/services/connected-app/tools/minutes.tool';
import { CalendarAppTool } from '../../application/services/connected-app/tools/calendar.tool';
import { SearchMinutesAppTool } from '../../application/services/connected-app/tools/search-minutes.tool';
import { TasksAppTool } from '../../application/services/connected-app/tools/tasks.tool';
import { RoleHoldersAppTool } from '../../application/services/connected-app/tools/role-holders.tool';
import { YourWeekAppTool } from '../../application/services/connected-app/tools/your-week.tool';
import { APP_SIGN_IN_PROVIDER } from '#domain/adapters/app-sign-in.interface';
import { AI_CONNECTION_REPOSITORY } from '#domain/repositories/ai-connection.repository.interface';
import { USER_SETTINGS_REPOSITORY } from '#domain/repositories/notification.repository.interface';
import { SupabaseAiConnectionRepository } from '../../infrastructure/supabase/repositories/supabase-ai-connection.repository';
import { SupabaseUserSettingsRepository } from '../../infrastructure/supabase/repositories/supabase-user-settings.repository';
import { SupabaseAppSignInProvider } from '../../infrastructure/supabase/supabase-app-sign-in.provider';
import {
  AiConnectionController,
  ConnectedAiAppsController,
} from '../../interface/controllers/ai-connection.controller';
import { McpController } from '../../interface/controllers/mcp.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AiSuggestionModule } from '../ai-suggestion/ai-suggestion.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { ChapterModule } from '../chapter/chapter.module';
import { EventModule } from '../event/event.module';
import { MeetingModule } from '../meeting/meeting.module';
import { MemberModule } from '../member/member.module';
import { RbacModule } from '../rbac/rbac.module';
import { TaskModule } from '../task/task.module';

/** Members' own AI apps connected to Frapp, and the `/mcp` they ask (#8039). */
@Module({
  imports: [
    AiSuggestionModule,
    AnalyticsModule,
    AuthModule,
    ChapterModule,
    EventModule,
    MeetingModule,
    MemberModule,
    RbacModule,
    TaskModule,
  ],
  controllers: [
    AiConnectionController,
    ConnectedAiAppsController,
    McpController,
  ],
  providers: [
    AuthSyncInterceptor,
    AiConnectionService,
    ConnectedAppService,
    YourWeekAppTool,
    TasksAppTool,
    EventAppTool,
    CalendarAppTool,
    MinutesAppTool,
    SearchMinutesAppTool,
    RoleHoldersAppTool,
    { provide: APP_SIGN_IN_PROVIDER, useClass: SupabaseAppSignInProvider },
    {
      provide: AI_CONNECTION_REPOSITORY,
      useClass: SupabaseAiConnectionRepository,
    },
    {
      provide: USER_SETTINGS_REPOSITORY,
      useClass: SupabaseUserSettingsRepository,
    },
  ],
})
export class ConnectedAppModule {}

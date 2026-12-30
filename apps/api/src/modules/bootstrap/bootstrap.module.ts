import { Module } from '@nestjs/common';
import { BootstrapService } from '../../application/services/bootstrap.service';
import { BootstrapController } from '../../interface/controllers/bootstrap.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { ActivityModule } from '../activity/activity.module';
import { AiConsentModule } from '../ai-consent/ai-consent.module';
import { AuthModule } from '../auth/auth.module';
import { ChapterModule } from '../chapter/chapter.module';
import { ChapterDocumentModule } from '../chapter-document/chapter-document.module';
import { ChatModule } from '../chat/chat.module';
import { ChatBlockModule } from '../chat-block/chat-block.module';
import { ChatTimeoutModule } from '../chat-timeout/chat-timeout.module';
import { CouncilModule } from '../council/council.module';
import { MemberModule } from '../member/member.module';
import { EventModule } from '../event/event.module';
import { NewFrappPreviewModule } from '../new-frapp-preview/new-frapp-preview.module';
import { NotificationModule } from '../notification/notification.module';
import { RbacModule } from '../rbac/rbac.module';
import { ReleaseRingModule } from '../release-ring/release-ring.module';
import { SharedConversationModule } from '../shared-conversation/shared-conversation.module';
import { TaskModule } from '../task/task.module';
import { UserModule } from '../user/user.module';

/** `GET /v1/bootstrap` (#4709): reads from the modules whose routes it stands in for. */
@Module({
  imports: [
    ActivityModule,
    AiConsentModule,
    AuthModule,
    ChapterDocumentModule,
    ChapterModule,
    ChatBlockModule,
    ChatModule,
    ChatTimeoutModule,
    CouncilModule,
    EventModule,
    MemberModule,
    NewFrappPreviewModule,
    NotificationModule,
    RbacModule,
    ReleaseRingModule,
    SharedConversationModule,
    TaskModule,
    UserModule,
  ],
  controllers: [BootstrapController],
  providers: [AuthSyncInterceptor, BootstrapService],
})
export class BootstrapModule {}

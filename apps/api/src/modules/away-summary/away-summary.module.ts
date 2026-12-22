import { Module } from '@nestjs/common';
import { AwaySummaryService } from '../../application/services/chat-catch-up/away-summary.service';
import { AwaySummaryController } from '../../interface/controllers/away-summary.controller';
import { AiEnabledGuard } from '../../interface/guards/ai-enabled.guard';
import { AiConsentModule } from '../ai-consent/ai-consent.module';
import { AiModule } from '../ai/ai.module';
import { ChatCatchUpModule } from '../chat-catch-up/chat-catch-up.module';
import { ChatModule } from '../chat/chat.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * Catch me up (#8298): what a member missed while they were away. One route,
 * no table, no background work: the gateway (`AiModule`) carries the consent
 * check, the spend hold and the usage record, as for every model call. Its
 * own module because the unread counts it starts from are `ChatModule`'s,
 * which the chat reader Ask shares (`ChatCatchUpModule`) has no need of.
 */
@Module({
  imports: [
    AiModule,
    AiConsentModule,
    ChatCatchUpModule,
    ChatModule,
    RbacModule,
  ],
  controllers: [AwaySummaryController],
  providers: [AwaySummaryService, AiEnabledGuard],
})
export class AwaySummaryModule {}

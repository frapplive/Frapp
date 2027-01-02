import { Module } from '@nestjs/common';
import { BackworkSortService } from '../../application/services/backwork-sort/backwork-sort.service';
import { BackworkSortController } from '../../interface/controllers/backwork-sort.controller';
import { AiEnabledGuard } from '../../interface/guards/ai-enabled.guard';
import { AiConsentModule } from '../ai-consent/ai-consent.module';
import { AiModule } from '../ai/ai.module';
import { BackworkModule } from '../backwork/backwork.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * Sorting an upload and finding the names on its scans (#9546). Its own
 * module so the backwork library never depends on the AI gateway; `AiModule`
 * carries the consent check, the spend hold and the usage record.
 */
@Module({
  imports: [BackworkModule, AiModule, AiConsentModule, RbacModule],
  controllers: [BackworkSortController],
  providers: [BackworkSortService, AiEnabledGuard],
})
export class BackworkSortModule {}

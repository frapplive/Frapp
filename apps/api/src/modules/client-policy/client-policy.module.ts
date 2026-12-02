import { Module } from '@nestjs/common';
import { ClientPolicyService } from '../../application/services/client-policy.service';
import { StagingAppFloorService } from '../../application/services/staging-app-floor.service';
import { ClientPolicyController } from '../../interface/controllers/client-policy.controller';
import { SupabaseStagingAppBuildRepository } from '../../infrastructure/supabase/repositories/supabase-staging-app-build.repository';
import { STAGING_APP_BUILD_REPOSITORY } from '#domain/repositories/staging-app-build.repository.interface';

@Module({
  controllers: [ClientPolicyController],
  providers: [
    ClientPolicyService,
    StagingAppFloorService,
    {
      provide: STAGING_APP_BUILD_REPOSITORY,
      useClass: SupabaseStagingAppBuildRepository,
    },
  ],
})
export class ClientPolicyModule {}

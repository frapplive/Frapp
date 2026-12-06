import { Global, Module } from '@nestjs/common';
import { ScheduledWorkProbe } from '../../application/workers/scheduled-work-probe.service';
import { SCHEDULED_WORK_REPOSITORY } from '#domain/repositories/scheduled-work.repository.interface';
import { SupabaseScheduledWorkRepository } from '../../infrastructure/supabase/repositories/supabase-scheduled-work.repository';

/**
 * The one read a tick that tells the every-minute jobs whether they have
 * anything due (#6061 step 5). Global because those jobs live in a dozen
 * modules and each asks it before its sweep.
 */
@Global()
@Module({
  providers: [
    ScheduledWorkProbe,
    {
      provide: SCHEDULED_WORK_REPOSITORY,
      useClass: SupabaseScheduledWorkRepository,
    },
  ],
  exports: [ScheduledWorkProbe],
})
export class ScheduledWorkModule {}

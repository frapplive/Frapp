import { Module } from '@nestjs/common';
import { RushMarkService } from '../../application/services/rush-mark.service';
import { RushPipelineService } from '../../application/services/rush-pipeline.service';
import { SupabaseRushMarkRepository } from '../../infrastructure/supabase/repositories/supabase-rush-mark.repository';
import { RUSH_MARK_REPOSITORY } from '#domain/repositories/rush-mark.repository.interface';
import { SupabaseRushPipelineRepository } from '../../infrastructure/supabase/repositories/supabase-rush-pipeline.repository';
import { RUSH_PIPELINE_REPOSITORY } from '#domain/repositories/rush-pipeline.repository.interface';
import { SupabaseRushBidVoteRepository } from '../../infrastructure/supabase/repositories/supabase-rush-bid-vote.repository';
import { RUSH_BID_VOTE_REPOSITORY } from '#domain/repositories/rush-bid-vote.repository.interface';
import { SupabaseRushCandidateRepository } from '../../infrastructure/supabase/repositories/supabase-rush-candidate.repository';
import { RUSH_CANDIDATE_REPOSITORY } from '#domain/repositories/rush-candidate.repository.interface';
import { AuthModule } from '../auth/auth.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * A prospect's marks and the pipeline they sit in, apart from `RushModule`
 * because `InviteModule`, which `RushModule` imports, needs them too: an
 * invite sent from a prospect marks them joined when it is redeemed.
 */
@Module({
  // AuthModule → USER_REPOSITORY, for members' names.
  imports: [AuthModule, RbacModule],
  providers: [
    RushMarkService,
    RushPipelineService,
    { provide: RUSH_MARK_REPOSITORY, useClass: SupabaseRushMarkRepository },
    {
      provide: RUSH_PIPELINE_REPOSITORY,
      useClass: SupabaseRushPipelineRepository,
    },
    // The pipeline shows what the chapter's votes on a prospect decided.
    {
      provide: RUSH_BID_VOTE_REPOSITORY,
      useClass: SupabaseRushBidVoteRepository,
    },
    {
      provide: RUSH_CANDIDATE_REPOSITORY,
      useClass: SupabaseRushCandidateRepository,
    },
  ],
  exports: [
    RushMarkService,
    RushPipelineService,
    RUSH_PIPELINE_REPOSITORY,
    RUSH_BID_VOTE_REPOSITORY,
    RUSH_CANDIDATE_REPOSITORY,
  ],
})
export class RushMarkModule {}

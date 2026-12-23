import { Inject, Injectable } from '@nestjs/common';
import { rushLegacyBidStatus } from '@repo/validation';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type {
  IRushMarkRepository,
  RushMarkWrite,
} from '#domain/repositories/rush-mark.repository.interface';
import type {
  RushBidState,
  RushCandidateRow,
} from '#domain/entities/rush-candidate.entity';

@Injectable()
export class SupabaseRushMarkRepository implements IRushMarkRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async mark(
    candidateId: string,
    chapterId: string,
    from: RushBidState,
    mark: RushMarkWrite,
  ): Promise<RushCandidateRow | null> {
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .update({
        ...mark,
        ...(mark.bid_state
          ? { bid_status: rushLegacyBidStatus(mark.bid_state) }
          : {}),
      })
      .eq('id', candidateId)
      .eq('chapter_id', chapterId)
      .eq('bid_state', from)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async hasWithdrawnInterest(
    pnmId: string,
    chapterId: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('pnm_interests')
      .select('id')
      .eq('pnm_id', pnmId)
      .eq('chapter_id', chapterId)
      .not('withdrawn_at', 'is', null)
      .limit(1);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }
}

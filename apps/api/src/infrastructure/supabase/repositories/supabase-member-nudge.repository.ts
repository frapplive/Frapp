import { Inject, Injectable } from '@nestjs/common';
import type { IMemberNudgeRepository } from '#domain/repositories/member-nudge.repository.interface';
import type { FrappSupabaseClient } from '../database.types';
import { SUPABASE_CLIENT } from '../supabase.provider';
import { SupabaseQueryError } from '../supabase-query-error';

/**
 * `member_nudges` (#4781), kept only to clear the words left on cards that
 * were showing when the feature was taken out. RLS on and no policies: the
 * API's service role is the only reader. Both writes are per person or for
 * every chapter at once, by design: neither serves a request in a chapter.
 */
@Injectable()
export class SupabaseMemberNudgeRepository implements IMemberNudgeRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async deleteWrittenByUser(userId: string): Promise<void> {
    const { error } = await this.supabase
      .from('member_nudges')
      .delete()
      .eq('user_id', userId)
      .eq('status', 'showing')
      .neq('written_by', 'plain');
    if (error) throw new SupabaseQueryError(error);
  }

  async closeAllShowing(now: string): Promise<number> {
    const { data, error } = await this.supabase
      .from('member_nudges')
      .update({
        status: 'expired',
        closed_at: now,
        title: null,
        body: null,
        start_here: null,
      })
      .eq('status', 'showing')
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return data?.length ?? 0;
  }
}

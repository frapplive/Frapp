import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, TablesInsert } from '../database.types';
import type {
  IPollVoteRepository,
  PollVoteOptionTotalRow,
} from '#domain/repositories/poll-vote.repository.interface';
import type { PollVote } from '#domain/entities/poll-vote.entity';
import { SupabaseQueryError } from '../supabase-query-error';

/**
 * No method here reads whole `poll_votes` rows to count them (#568): the tally
 * goes through the `GROUP BY` RPC below. It emits one row per (poll, option)
 * and an RPC result is subject to `max_rows` like a table read, so it is safe
 * for the one poll `getPoll` passes and not for a long list of them.
 */
@Injectable()
export class SupabasePollVoteRepository implements IPollVoteRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async aggregateOptionTotalsByMessages(
    messageIds: string[],
  ): Promise<PollVoteOptionTotalRow[]> {
    if (messageIds.length === 0) {
      return [];
    }
    const { data, error } = await this.supabase.rpc(
      'get_poll_vote_option_totals',
      { p_message_ids: messageIds },
    );
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => ({
      message_id: row.message_id,
      option_index: row.option_index,
      vote_count: Number(row.vote_count),
    }));
  }

  async findByMessageAndUser(
    messageId: string,
    userId: string,
  ): Promise<PollVote[]> {
    const { data, error } = await this.supabase
      .from('poll_votes')
      .select('*')
      .eq('message_id', messageId)
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
    return data || [];
  }

  async create(data: TablesInsert<'poll_votes'>): Promise<PollVote> {
    const { data: created, error } = await this.supabase
      .from('poll_votes')
      .insert(data)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return created;
  }

  async createMany(data: TablesInsert<'poll_votes'>[]): Promise<PollVote[]> {
    if (data.length === 0) {
      return [];
    }

    const { data: created, error } = await this.supabase
      .from('poll_votes')
      .insert(data)
      .select();
    if (error) throw new SupabaseQueryError(error);
    return created || [];
  }

  async deleteByMessageAndUser(
    messageId: string,
    userId: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('poll_votes')
      .delete()
      .eq('message_id', messageId)
      .eq('user_id', userId);
    if (error) throw new SupabaseQueryError(error);
  }
}

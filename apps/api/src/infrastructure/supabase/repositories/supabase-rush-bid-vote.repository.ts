import { Inject, Injectable } from '@nestjs/common';
import type { RushBidVoteAnswer, RushBidVoteStartMode } from '@repo/validation';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient, Json } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchCountedPages } from '../supabase.utils';
import type {
  IRushBidVoteRepository,
  RushBidVoteCastOutcome,
  RushBidVoteCloseOutcome,
  RushBidVoteEndOutcome,
  RushBidVoteExtendOutcome,
  RushBidVoteOpenOutcome,
  RushBidVoteRecordOutcome,
  RushBidVoteSkipOutcome,
  RushBidVoteStartOutcome,
} from '#domain/repositories/rush-bid-vote.repository.interface';
import type {
  RushBidVote,
  RushBidVoteBallot,
  RushBidVoteName,
  RushBidVoteNameReading,
  RushBidVoteSettled,
  RunningRushBidVote,
} from '#domain/entities/rush-bid-vote.entity';

/** A function's jsonb answer, in the shape its interface method documents. */
function answered<Outcome>(result: {
  data: Json | null;
  error: ConstructorParameters<typeof SupabaseQueryError>[0] | null;
}): Outcome {
  if (result.error) throw new SupabaseQueryError(result.error);
  return result.data as unknown as Outcome;
}

@Injectable()
export class SupabaseRushBidVoteRepository implements IRushBidVoteRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async start(
    chapterId: string,
    actorId: string,
    mode: RushBidVoteStartMode,
    closesAt: string | null,
  ): Promise<RushBidVoteStartOutcome> {
    return answered(
      await this.supabase.rpc('start_rush_bid_vote', {
        p_chapter_id: chapterId,
        p_actor_id: actorId,
        p_mode: mode,
        p_closes_at: closesAt,
      }),
    );
  }

  async recordResults(
    chapterId: string,
    actorId: string,
    results: readonly { candidate_id: string; passed: boolean }[],
  ): Promise<RushBidVoteRecordOutcome> {
    return answered(
      await this.supabase.rpc('record_rush_bid_vote_results', {
        p_chapter_id: chapterId,
        p_actor_id: actorId,
        p_results: results.map(({ candidate_id, passed }) => ({
          candidate_id,
          passed,
        })),
      }),
    );
  }

  async cast(
    chapterId: string,
    nameId: string,
    userId: string,
    answer: RushBidVoteAnswer,
  ): Promise<RushBidVoteCastOutcome> {
    return answered(
      await this.supabase.rpc('cast_rush_bid_vote', {
        p_chapter_id: chapterId,
        p_name_id: nameId,
        p_user_id: userId,
        p_answer: answer,
      }),
    );
  }

  async openName(
    chapterId: string,
    nameId: string,
  ): Promise<RushBidVoteOpenOutcome> {
    return answered(
      await this.supabase.rpc('open_rush_bid_vote_name', {
        p_chapter_id: chapterId,
        p_name_id: nameId,
      }),
    );
  }

  async skipName(
    chapterId: string,
    nameId: string,
  ): Promise<RushBidVoteSkipOutcome> {
    return answered(
      await this.supabase.rpc('skip_rush_bid_vote_name', {
        p_chapter_id: chapterId,
        p_name_id: nameId,
      }),
    );
  }

  async closeName(
    chapterId: string,
    nameId: string,
  ): Promise<RushBidVoteCloseOutcome> {
    return answered(
      await this.supabase.rpc('close_rush_bid_vote', {
        p_chapter_id: chapterId,
        p_vote_id: null,
        p_name_id: nameId,
      }),
    );
  }

  async closeDay(
    chapterId: string,
    voteId: string,
  ): Promise<RushBidVoteCloseOutcome> {
    return answered(
      await this.supabase.rpc('close_rush_bid_vote', {
        p_chapter_id: chapterId,
        p_vote_id: voteId,
        p_name_id: null,
      }),
    );
  }

  async extend(
    chapterId: string,
    voteId: string,
  ): Promise<RushBidVoteExtendOutcome> {
    return answered(
      await this.supabase.rpc('extend_rush_bid_vote', {
        p_chapter_id: chapterId,
        p_vote_id: voteId,
      }),
    );
  }

  async end(chapterId: string, voteId: string): Promise<RushBidVoteEndOutcome> {
    return answered(
      await this.supabase.rpc('end_rush_bid_vote', {
        p_chapter_id: chapterId,
        p_vote_id: voteId,
      }),
    );
  }

  async settleDue(chapterId: string | null): Promise<RushBidVoteSettled[]> {
    const { votes } = answered<{ votes: RushBidVoteSettled[] }>(
      await this.supabase.rpc('settle_due_rush_bid_votes', {
        p_chapter_id: chapterId,
      }),
    );
    return votes;
  }

  async findRunning(chapterId: string): Promise<RunningRushBidVote | null> {
    const { data, error } = await this.supabase
      .from('rush_bid_votes')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('status', 'open')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data as RunningRushBidVote | null;
  }

  async findVote(
    voteId: string,
    chapterId: string,
  ): Promise<RushBidVote | null> {
    const { data, error } = await this.supabase
      .from('rush_bid_votes')
      .select('*')
      .eq('id', voteId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findName(
    nameId: string,
    chapterId: string,
  ): Promise<RushBidVoteName | null> {
    const { data, error } = await this.supabase
      .from('rush_bid_vote_names')
      .select('*')
      .eq('id', nameId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async listNames(
    voteId: string,
    chapterId: string,
  ): Promise<RushBidVoteName[]> {
    const { data, error } = await this.supabase
      .from('rush_bid_vote_names')
      .select('*')
      .eq('vote_id', voteId)
      .eq('chapter_id', chapterId)
      .order('position', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async listReadings(
    voteId: string,
    chapterId: string,
    userId: string,
  ): Promise<RushBidVoteNameReading[]> {
    const { data, error } = await this.supabase.rpc('rush_bid_vote_names_for', {
      p_chapter_id: chapterId,
      p_vote_id: voteId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async listSettledNames(chapterId: string): Promise<RushBidVoteName[]> {
    // Paged, as the pipeline's other reads are: results add up across every
    // rush the chapter runs. `id` breaks a tie, since a day vote settles
    // every name at one instant.
    const { rows } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .from('rush_bid_vote_names')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .eq('status', 'closed')
          .order('closed_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    return rows;
  }

  async listBallots(
    nameId: string,
  ): Promise<Pick<RushBidVoteBallot, 'user_id' | 'answer'>[]> {
    const { data, error } = await this.supabase
      .from('rush_bid_vote_ballots')
      .select('user_id, answer')
      .eq('name_id', nameId);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async listMemberIds(chapterId: string): Promise<string[]> {
    const { data, error } = await this.supabase.rpc('rush_bid_vote_members', {
      p_chapter_id: chapterId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }
}

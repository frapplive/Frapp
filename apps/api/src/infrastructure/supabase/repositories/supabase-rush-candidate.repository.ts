import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import type { IRushCandidateRepository } from '#domain/repositories/rush-candidate.repository.interface';
import type { RushCandidate } from '#domain/entities/rush-candidate.entity';
import { SupabaseQueryError } from '../supabase-query-error';

/** The most matches a name lookup lists for the picker. */
const RUSH_NAME_MATCHES_MAX = 20;

/**
 * The columns a {@link RushCandidate} carries. The card and the candidate
 * routes spread a candidate into their responses, so this never reads `*`:
 * the pipeline's owner, contact and follow-up columns (#5934) stay off a chat
 * card. `SupabaseRushPipelineRepository` reads those.
 */
const CANDIDATE_COLUMNS =
  'id, chapter_id, display_name, name_key, user_id, stage, closed_reason, bid_status, bid_state, created_by, created_at';

@Injectable()
export class SupabaseRushCandidateRepository implements IRushCandidateRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findById(id: string, chapterId: string): Promise<RushCandidate | null> {
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .select(CANDIDATE_COLUMNS)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByNameKey(
    chapterId: string,
    nameKey: string,
  ): Promise<RushCandidate[]> {
    // A single-row read would 500 on two matches; the service decides.
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .select(CANDIDATE_COLUMNS)
      .eq('chapter_id', chapterId)
      .eq('name_key', nameKey)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(RUSH_NAME_MATCHES_MAX);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async create(
    data: Omit<RushCandidate, 'id' | 'name_key' | 'created_at'> & {
      id?: string;
      created_at?: string;
    },
  ): Promise<RushCandidate> {
    const { data: created, error } = await this.supabase
      .from('rush_candidates')
      .insert({
        chapter_id: data.chapter_id,
        display_name: data.display_name,
        user_id: data.user_id,
        stage: data.stage,
        closed_reason: data.closed_reason,
        bid_status: data.bid_status,
        bid_state: data.bid_state,
        created_by: data.created_by,
        ...(data.id ? { id: data.id } : {}),
        ...(data.created_at ? { created_at: data.created_at } : {}),
      })
      .select(CANDIDATE_COLUMNS)
      .single();
    if (error) throw new SupabaseQueryError(error);
    return created;
  }
}

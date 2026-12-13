import { Inject, Injectable } from '@nestjs/common';
import { rushLegacyBidStatus } from '@repo/validation';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type {
  BidPnm,
  ClassBidCounts,
  IRushBidRepository,
  RushBidConfirmation,
  RushBidTransition,
} from '#domain/repositories/rush-bid.repository.interface';
import type {
  RushCandidateRow,
  RushCandidateTableRow,
} from '#domain/entities/rush-candidate.entity';

@Injectable()
export class SupabaseRushBidRepository implements IRushBidRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async transition(
    candidateId: string,
    chapterId: string,
    transition: RushBidTransition,
  ): Promise<RushCandidateRow | null> {
    const { set } = transition;
    let query = this.supabase
      .from('rush_candidates')
      .update({
        ...set,
        ...(set.bid_state
          ? { bid_status: rushLegacyBidStatus(set.bid_state) }
          : {}),
      })
      .eq('id', candidateId)
      .eq('chapter_id', chapterId)
      .in('bid_state', [...transition.from]);
    if (transition.open) {
      query = query.or(
        `bid_expires_at.is.null,bid_expires_at.gt.${transition.now}`,
      );
    }
    if (transition.recorded === true) {
      query = query.not('bid_acceptance_recorded_at', 'is', null);
    } else if (transition.recorded === false) {
      query = query.is('bid_acceptance_recorded_at', null);
    }
    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async saveConfirmation(row: {
    candidateId: string;
    chapterId: string;
    email: string | null;
    tokenHash: string | null;
  }): Promise<void> {
    const { error } = await this.supabase.from('rush_bid_confirmations').upsert(
      {
        candidate_id: row.candidateId,
        chapter_id: row.chapterId,
        email: row.email,
        token_hash: row.tokenHash,
        emailed_at: null,
        created_at: new Date().toISOString(),
      },
      { onConflict: 'candidate_id' },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async findConfirmation(
    candidateId: string,
    chapterId: string,
  ): Promise<RushBidConfirmation | null> {
    const { data, error } = await this.supabase
      .from('rush_bid_confirmations')
      .select('*')
      .eq('candidate_id', candidateId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findConfirmationByTokenHash(
    tokenHash: string,
  ): Promise<RushBidConfirmation | null> {
    const { data, error } = await this.supabase
      .from('rush_bid_confirmations')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async deleteConfirmation(
    candidateId: string,
    chapterId: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('rush_bid_confirmations')
      .delete()
      .eq('candidate_id', candidateId)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }

  async candidatesWithConfirmationEmail(
    chapterId: string,
  ): Promise<Set<string>> {
    const { data, error } = await this.supabase
      .from('rush_bid_confirmations')
      .select('candidate_id')
      .eq('chapter_id', chapterId)
      .not('emailed_at', 'is', null);
    if (error) throw new SupabaseQueryError(error);
    return new Set((data ?? []).map((row) => row.candidate_id));
  }

  async markConfirmationEmailed(
    candidateId: string,
    chapterId: string,
    at: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('rush_bid_confirmations')
      .update({ emailed_at: at })
      .eq('candidate_id', candidateId)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }

  async setSeat(
    candidateId: string,
    chapterId: string,
    inviteId: string | null,
    previous?: string | null,
  ): Promise<RushCandidateRow | null> {
    let query = this.supabase
      .from('rush_candidates')
      .update({ bid_invite_id: inviteId, bid_invite_sent: inviteId !== null })
      .eq('id', candidateId)
      .eq('chapter_id', chapterId)
      .eq('bid_state', 'accepted');
    if (previous !== undefined) {
      query =
        previous === null
          ? query.is('bid_invite_id', null)
          : query.eq('bid_invite_id', previous);
    }
    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByBidTokenHash(
    tokenHash: string,
  ): Promise<RushCandidateTableRow | null> {
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .select('*')
      .eq('bid_token_hash', tokenHash)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findForRecipient(
    pnmIds: readonly string[],
    userId: string,
  ): Promise<RushCandidateTableRow[]> {
    const [byPnm, byUser] = await Promise.all([
      pnmIds.length === 0
        ? Promise.resolve([] as RushCandidateTableRow[])
        : this.supabase
            .from('rush_candidates')
            .select('*')
            .in('pnm_id', [...pnmIds])
            .then(({ data, error }) => {
              if (error) throw new SupabaseQueryError(error);
              return data ?? [];
            }),
      this.supabase
        .from('rush_candidates')
        .select('*')
        .eq('user_id', userId)
        .then(({ data, error }) => {
          if (error) throw new SupabaseQueryError(error);
          return data ?? [];
        }),
    ]);
    const seen = new Set<string>();
    return [...byPnm, ...byUser].filter((row) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
  }

  async findBySeatInvite(
    inviteId: string,
  ): Promise<RushCandidateTableRow | null> {
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .select('*')
      .eq('bid_invite_id', inviteId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async countClassBids(
    chapterId: string,
    classId: string | null,
    now: string,
  ): Promise<ClassBidCounts> {
    let query = this.supabase
      .from('rush_candidates')
      .select('bid_state, bid_expires_at')
      .eq('chapter_id', chapterId)
      .in('bid_state', ['extended', 'accepted', 'expired']);
    query =
      classId === null
        ? query.is('pledge_class_id', null)
        : query.eq('pledge_class_id', classId);
    const { data, error } = await query;
    if (error) throw new SupabaseQueryError(error);
    const at = new Date(now).getTime();
    const counts: ClassBidCounts = { yes: 0, out: 0, expired: 0 };
    for (const row of data ?? []) {
      if (row.bid_state === 'accepted') counts.yes += 1;
      else if (row.bid_state === 'expired') counts.expired += 1;
      else if (
        row.bid_expires_at !== null &&
        new Date(row.bid_expires_at).getTime() <= at
      ) {
        counts.expired += 1;
      } else counts.out += 1;
    }
    return counts;
  }

  async findPnms(ids: readonly string[]): Promise<BidPnm[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.supabase
      .from('pnms')
      .select(
        'id, first_name, last_name, preferred_name, school_email, email_verified_at',
      )
      .in('id', [...ids]);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findVerifiedPnmIdsByEmail(email: string): Promise<string[]> {
    const clean = email.trim().toLowerCase();
    if (!clean) return [];
    const { data, error } = await this.supabase
      .from('pnms')
      .select('id')
      .eq('school_email', clean)
      .not('email_verified_at', 'is', null)
      .is('merged_into_id', null);
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => row.id);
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

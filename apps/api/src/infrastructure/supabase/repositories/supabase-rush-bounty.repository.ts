import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchAllPages } from '../supabase.utils';
import type {
  IRushBountyRepository,
  NewRushBounty,
  RushBountyChanges,
  RushBountyProspect,
  RushBountyTakeOutcome,
  RushBountyTakeRefusal,
  RushPointsEarned,
} from '#domain/repositories/rush-bounty.repository.interface';
import type {
  RushBounty,
  RushBountyClaim,
  RushBountySeason,
} from '#domain/entities/rush-bounty.entity';

const UNIQUE_VIOLATION = '23505';

/** What `take_rush_bounty` raises, by the reason the API gives. */
const TAKE_REFUSALS: readonly RushBountyTakeRefusal[] = [
  'not_found',
  'ended',
  'take_first',
  'no_seats_to_take',
  'limit_reached',
  'full',
];

function takeRefusal(message: string): RushBountyTakeRefusal | null {
  const match = /rush_bounty\.([a-z_]+)/.exec(message);
  const reason = match?.[1];
  return TAKE_REFUSALS.find((refusal) => refusal === reason) ?? null;
}

@Injectable()
export class SupabaseRushBountyRepository implements IRushBountyRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findOpenSeason(chapterId: string): Promise<RushBountySeason | null> {
    const { data, error } = await this.supabase
      .from('rush_bounty_seasons')
      .select('*')
      .eq('chapter_id', chapterId)
      .is('ended_at', null)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async openSeason(
    chapterId: string,
    actorId: string,
  ): Promise<RushBountySeason> {
    const { data, error } = await this.supabase
      .from('rush_bounty_seasons')
      .insert({ chapter_id: chapterId, started_by: actorId })
      .select('*')
      .single();
    if (error?.code === UNIQUE_VIOLATION) {
      // Another request opened it first: there is one open season a chapter.
      const open = await this.findOpenSeason(chapterId);
      if (open) return open;
    }
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async listBounties(
    chapterId: string,
    seasonId: string,
  ): Promise<RushBounty[]> {
    return fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('rush_bounties')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .eq('season_id', seasonId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
  }

  async findBounty(
    chapterId: string,
    bountyId: string,
  ): Promise<RushBounty | null> {
    const { data, error } = await this.supabase
      .from('rush_bounties')
      .select('*')
      .eq('id', bountyId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async createBounty(
    chapterId: string,
    bounty: NewRushBounty,
  ): Promise<RushBounty> {
    const { data, error } = await this.supabase
      .from('rush_bounties')
      .insert({ ...bounty, chapter_id: chapterId })
      .select('*')
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async updateBounty(
    chapterId: string,
    bountyId: string,
    changes: RushBountyChanges,
  ): Promise<RushBounty | null> {
    const { data, error } = await this.supabase
      .from('rush_bounties')
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('id', bountyId)
      .eq('chapter_id', chapterId)
      .is('ended_at', null)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async endBounty(
    chapterId: string,
    bountyId: string,
  ): Promise<RushBounty | null> {
    const now = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('rush_bounties')
      .update({ ended_at: now, updated_at: now })
      .eq('id', bountyId)
      .eq('chapter_id', chapterId)
      .is('ended_at', null)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async listClaims(
    chapterId: string,
    bountyIds: readonly string[],
  ): Promise<RushBountyClaim[]> {
    if (bountyIds.length === 0) return [];
    return fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('rush_bounty_claims')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .in('bounty_id', [...bountyIds])
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
  }

  async findClaim(
    chapterId: string,
    claimId: string,
  ): Promise<RushBountyClaim | null> {
    const { data, error } = await this.supabase
      .from('rush_bounty_claims')
      .select('*')
      .eq('id', claimId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async take(
    chapterId: string,
    bountyId: string,
    memberId: string,
    status: 'working' | 'turned_in',
    proofNote: string | null,
    candidateId: string | null,
  ): Promise<RushBountyTakeOutcome> {
    const { data, error } = await this.supabase.rpc('take_rush_bounty', {
      p_bounty_id: bountyId,
      p_chapter_id: chapterId,
      p_member_id: memberId,
      p_status: status,
      p_proof_note: proofNote,
      p_candidate_id: candidateId,
    });
    if (error) {
      const reason = takeRefusal(error.message);
      if (reason) return { ok: false, reason };
      // The member's claim was started first elsewhere (another tab or
      // device): the one-open-claim index.
      if (error.code === UNIQUE_VIOLATION) {
        return { ok: false, reason: 'taken' };
      }
      throw new SupabaseQueryError(error);
    }
    const claim = data?.[0];
    if (!claim) return { ok: false, reason: 'not_found' };
    return { ok: true, claim };
  }

  async turnIn(
    chapterId: string,
    claimId: string,
    memberId: string,
    proofNote: string,
    candidateId: string | null,
    pointsDue: number,
  ): Promise<RushBountyClaim | null> {
    const now = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('rush_bounty_claims')
      .update({
        status: 'turned_in',
        proof_note: proofNote,
        candidate_id: candidateId,
        points_due: pointsDue,
        turned_in_at: now,
        updated_at: now,
      })
      .eq('id', claimId)
      .eq('chapter_id', chapterId)
      .eq('member_id', memberId)
      .in('status', ['working', 'sent_back'])
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async giveBack(
    chapterId: string,
    claimId: string,
    memberId: string,
  ): Promise<RushBountyClaim | null> {
    const { data, error } = await this.supabase
      .from('rush_bounty_claims')
      .update({ status: 'given_back', updated_at: new Date().toISOString() })
      .eq('id', claimId)
      .eq('chapter_id', chapterId)
      .eq('member_id', memberId)
      .in('status', ['working', 'turned_in', 'sent_back'])
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async sendBack(
    chapterId: string,
    claimId: string,
    deciderId: string,
    reason: string,
  ): Promise<RushBountyClaim | null> {
    const now = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('rush_bounty_claims')
      .update({
        status: 'sent_back',
        sent_back_reason: reason,
        sent_back_at: now,
        decided_by: deciderId,
        updated_at: now,
      })
      .eq('id', claimId)
      .eq('chapter_id', chapterId)
      .eq('status', 'turned_in')
      .neq('member_id', deciderId)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async confirm(
    chapterId: string,
    claimId: string,
    deciderId: string,
  ): Promise<RushBountyClaim | null> {
    const { data, error } = await this.supabase.rpc(
      'confirm_rush_bounty_claim',
      {
        p_claim_id: claimId,
        p_chapter_id: chapterId,
        p_decided_by: deciderId,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }

  async earnedInSeason(
    chapterId: string,
    seasonId: string,
  ): Promise<RushPointsEarned[]> {
    const rows = await fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('rush_point_entries')
          .select(
            'member_id, amount',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('chapter_id', chapterId)
          .eq('season_id', seasonId)
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    const totals = new Map<string, number>();
    for (const row of rows) {
      totals.set(row.member_id, (totals.get(row.member_id) ?? 0) + row.amount);
    }
    return [...totals].map(([member_id, earned]) => ({ member_id, earned }));
  }

  async findProspects(
    chapterId: string,
    candidateIds: readonly string[],
  ): Promise<RushBountyProspect[]> {
    const unique = [...new Set(candidateIds)];
    if (unique.length === 0) return [];
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .select('id, display_name, user_id')
      .eq('chapter_id', chapterId)
      .in('id', unique);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }
}

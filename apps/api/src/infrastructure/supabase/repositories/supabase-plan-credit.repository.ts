import { Inject, Injectable } from '@nestjs/common';
import type {
  ChapterReferral,
  FreeMonthsRule,
  IPlanCreditRepository,
  PlanCredit,
} from '#domain/repositories/plan-credit.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

const COLUMNS =
  'id, chapter_id, months, reason, other_chapter_id, created_at, applied_at, active_through';

/** How long one replica holds a credit. A crash frees it after this. */
const CLAIM_FOR_MS = 10 * 60_000;

/** One sweep's worth; the next takes the rest. */
const SWEEP_LIMIT = 200;

@Injectable()
export class SupabasePlanCreditRepository implements IPlanCreditRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async recordReferral(newChapterId: string, slug: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('record_chapter_referral', {
      p_new_chapter: newChapterId,
      p_slug: slug,
    });
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }

  async settleReferrals(
    { members, weeks, yearly }: FreeMonthsRule,
    months: number,
  ): Promise<number> {
    const { data, error } = await this.supabase.rpc(
      'settle_chapter_referrals',
      {
        p_members: members,
        p_weeks: weeks,
        p_months: months,
        p_yearly: yearly,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? 0;
  }

  /** Across chapters on purpose: it feeds the sweep. */
  async findUnapplied(): Promise<PlanCredit[]> {
    const { data, error } = await this.supabase
      .from('plan_credits')
      .select(COLUMNS)
      .is('applied_at', null)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(SWEEP_LIMIT);
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async claim(id: string): Promise<boolean> {
    const now = Date.now();
    const { data, error } = await this.supabase
      .from('plan_credits')
      .update({ claimed_at: new Date(now).toISOString() })
      .eq('id', id)
      .is('applied_at', null)
      .or(
        `claimed_at.is.null,claimed_at.lt.${new Date(now - CLAIM_FOR_MS).toISOString()}`,
      )
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return data.length > 0;
  }

  async release(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('plan_credits')
      .update({ claimed_at: null })
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
  }

  async markApplied(id: string, activeThrough: string | null): Promise<void> {
    const { error } = await this.supabase
      .from('plan_credits')
      .update({
        applied_at: new Date().toISOString(),
        active_through: activeThrough,
      })
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
  }

  /** Across chapters on purpose: it feeds the sweep. */
  async findUntold(since: Date): Promise<PlanCredit[]> {
    const { data, error } = await this.supabase
      .from('plan_credits')
      .select(COLUMNS)
      .is('told_at', null)
      .gte('applied_at', since.toISOString())
      .order('created_at', { ascending: true })
      .limit(SWEEP_LIMIT);
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async claimTelling(id: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('plan_credits')
      .update({ told_at: new Date().toISOString() })
      .eq('id', id)
      .is('told_at', null)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return data.length > 0;
  }

  async releaseTelling(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('plan_credits')
      .update({ told_at: null })
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
  }

  async findByChapter(chapterId: string): Promise<PlanCredit[]> {
    const { data, error } = await this.supabase
      .from('plan_credits')
      .select(COLUMNS)
      .eq('chapter_id', chapterId)
      .order('created_at', { ascending: false })
      .limit(SWEEP_LIMIT);
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findReferralsFrom(chapterId: string): Promise<ChapterReferral[]> {
    const { data, error } = await this.supabase
      .from('chapter_referrals')
      .select('new_chapter_id, created_at, earned_at')
      .eq('from_chapter_id', chapterId)
      .order('created_at', { ascending: false })
      .limit(SWEEP_LIMIT);
    if (error) throw new SupabaseQueryError(error);
    return data;
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type {
  CouncilReviewDecision,
  CouncilReviewStatus,
} from '@repo/validation';
import type {
  ClaimedCouncilReviewMail,
  CouncilReviewFacts,
  DecideCouncilReviewResult,
} from '#domain/entities/council-review.entity';
import type { ICouncilReviewRepository } from '#domain/repositories/council-review.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

/**
 * Council reviews (#8756). Every read and write names one council, or the
 * hash of the one link that opens it; the steps that change a council are
 * `decide_council_review`'s, one transaction each.
 */
@Injectable()
export class SupabaseCouncilReviewRepository implements ICouncilReviewRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async saveStart(
    councilId: string,
    start: { started_title: string; reference: string | null },
  ): Promise<void> {
    const { error } = await this.supabase
      .from('council_reviews')
      .update(start)
      .eq('council_id', councilId);
    if (error) throw new SupabaseQueryError(error);
  }

  async find(councilId: string): Promise<{
    status: CouncilReviewStatus;
    started_by: string | null;
    decided_at: string | null;
  } | null> {
    const { data, error } = await this.supabase
      .from('council_reviews')
      .select('status, started_by, decided_at')
      .eq('council_id', councilId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findFacts(councilId: string): Promise<CouncilReviewFacts | null> {
    const { data, error } = await this.supabase.rpc('council_review_facts', {
      p_council_id: councilId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findCouncilByLink(linkHash: string): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('council_reviews')
      .select('council_id')
      .eq('link_hash', linkHash)
      .gt('link_expires_at', new Date().toISOString())
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data?.council_id ?? null;
  }

  async decide(
    linkHash: string,
    actor: string,
    decision: CouncilReviewDecision,
  ): Promise<DecideCouncilReviewResult> {
    const { data, error } = await this.supabase.rpc('decide_council_review', {
      p_link_hash: linkHash,
      p_actor: actor,
      p_decision: decision,
    });
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async answer(councilId: string, proof: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('council_reviews')
      .update({
        status: 'waiting',
        proof,
        mail_due_at: new Date().toISOString(),
        mail_attempts: 0,
      })
      .eq('council_id', councilId)
      .eq('status', 'asked')
      .select('council_id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async claimMail(
    limit: number,
    councilId?: string,
  ): Promise<ClaimedCouncilReviewMail[]> {
    const { data, error } = await this.supabase.rpc(
      'claim_council_review_mail',
      { p_limit: limit, ...(councilId ? { p_council_id: councilId } : {}) },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async setLink(
    councilId: string,
    linkHash: string,
    expiresAt: Date,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('council_reviews')
      .update({
        link_hash: linkHash,
        link_expires_at: expiresAt.toISOString(),
      })
      .eq('council_id', councilId);
    if (error) throw new SupabaseQueryError(error);
  }

  async settleMail(
    councilId: string,
    status: CouncilReviewStatus,
    nextDueAt: Date | null,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('council_reviews')
      .update({
        mail_due_at: nextDueAt?.toISOString() ?? null,
        mail_attempts: 0,
      })
      .eq('council_id', councilId)
      .eq('status', status);
    if (error) throw new SupabaseQueryError(error);
  }
}

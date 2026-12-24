import { Inject, Injectable } from '@nestjs/common';
import type {
  IPlanCancellationRepository,
  PlanCancellation,
} from '#domain/repositories/plan-cancellation.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

const COLUMNS = 'id, chapter_id, reason, comment, offer_taken';

@Injectable()
export class SupabasePlanCancellationRepository implements IPlanCancellationRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async record(
    cancellation: Omit<PlanCancellation, 'id'>,
  ): Promise<PlanCancellation> {
    const { data, error } = await this.supabase
      .from('plan_cancellations')
      .insert(cancellation)
      .select(COLUMNS)
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  /** Across chapters on purpose: it feeds the sweep that emails the team. */
  async findUnsent(since: Date): Promise<PlanCancellation[]> {
    const { data, error } = await this.supabase
      .from('plan_cancellations')
      .select(COLUMNS)
      .eq('reason', 'missing_something')
      .is('emailed_at', null)
      .gte('created_at', since.toISOString())
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async claimEmail(id: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('plan_cancellations')
      .update({ emailed_at: new Date().toISOString() })
      .eq('id', id)
      .is('emailed_at', null)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return data.length > 0;
  }

  async releaseEmail(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('plan_cancellations')
      .update({ emailed_at: null })
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import {
  SCHEDULED_WORK_KEYS,
  type IScheduledWorkRepository,
  type ScheduledWorkKey,
  type ScheduledWorkQuery,
} from '#domain/repositories/scheduled-work.repository.interface';
import { SupabaseQueryError } from '../supabase-query-error';

const KNOWN = new Set<string>(SCHEDULED_WORK_KEYS);

@Injectable()
export class SupabaseScheduledWorkRepository implements IScheduledWorkRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findDue(query: ScheduledWorkQuery): Promise<Set<ScheduledWorkKey>> {
    const { data, error } = await this.supabase.rpc('scheduled_work_due', {
      p_now: query.now.toISOString(),
      p_link_title_since: query.linkTitleSince.toISOString(),
      p_link_title_retry_before: query.linkTitleRetryBefore.toISOString(),
      p_link_title_max_attempts: query.linkTitleMaxAttempts,
      p_google_calendar_states_before:
        query.googleCalendarStatesBefore.toISOString(),
      p_corpus_fingerprint: query.corpusFingerprint,
    });
    if (error) throw new SupabaseQueryError(error);
    return new Set(
      (data ?? []).filter((key): key is ScheduledWorkKey => KNOWN.has(key)),
    );
  }
}

import { Inject, Injectable } from '@nestjs/common';
import type {
  ChapterCouncilMatches,
  CouncilJobRole,
  CouncilOfficerRow,
} from '#domain/entities/council-officer.entity';
import type { ICouncilOfficerRepository } from '#domain/repositories/council-officer.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

/** Officers a council can write to (#8921); the rules are the database's. */
@Injectable()
export class SupabaseCouncilOfficerRepository implements ICouncilOfficerRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async officers(
    councilId: string,
    jobs: readonly string[],
  ): Promise<CouncilOfficerRow[]> {
    const { data, error } = await this.supabase.rpc('council_officers', {
      p_council_id: councilId,
      p_labels: [...jobs],
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async jobRoles(
    chapterId: string,
    jobs: readonly string[],
  ): Promise<CouncilJobRole[]> {
    const { data, error } = await this.supabase.rpc('council_job_roles', {
      p_chapter_ids: [chapterId],
      p_labels: [...jobs],
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async matches(
    chapterId: string,
    jobs: readonly string[],
  ): Promise<ChapterCouncilMatches> {
    const { data, error } = await this.supabase.rpc('chapter_council_matches', {
      p_chapter_id: chapterId,
      p_labels: [...jobs],
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? { jobs: [], roles: [] };
  }

  async match(
    chapterId: string,
    job: string,
    answer: { role_ids: string[]; none: boolean },
    setBy: string,
  ): Promise<void> {
    const { error } = await this.supabase.rpc('match_chapter_council_role', {
      p_chapter_id: chapterId,
      p_label: job,
      p_role_ids: answer.role_ids,
      p_none: answer.none,
      p_set_by: setBy,
    });
    if (error) throw new SupabaseQueryError(error);
  }

  async self(
    chapterId: string,
    userId: string,
    jobs: readonly string[],
  ): Promise<{ officer: boolean; email_shared: boolean }> {
    const { data, error } = await this.supabase.rpc('council_officer_self', {
      p_chapter_id: chapterId,
      p_user_id: userId,
      p_labels: [...jobs],
    });
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? { officer: false, email_shared: true };
  }

  async setEmailShared(
    chapterId: string,
    userId: string,
    shared: boolean,
  ): Promise<void> {
    const off = this.supabase.from('chapter_council_email_off');
    const { error } = shared
      ? await off.delete().eq('chapter_id', chapterId).eq('user_id', userId)
      : await off.upsert(
          { chapter_id: chapterId, user_id: userId },
          { onConflict: 'chapter_id,user_id', ignoreDuplicates: true },
        );
    if (error) throw new SupabaseQueryError(error);
  }
}

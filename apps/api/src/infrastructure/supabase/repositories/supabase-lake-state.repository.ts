import { Inject, Injectable } from '@nestjs/common';
import type { ILakeStateRepository } from '#domain/repositories/lake-state.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

@Injectable()
export class SupabaseLakeStateRepository implements ILakeStateRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  // Each function answers null, and never zeros, when it can't tell the team apart.
  async readState(team: string[]) {
    const { data, error } = await this.supabase.rpc('lake_state', {
      p_team: team,
    });
    if (error) throw new SupabaseQueryError(error);
    if (!data) throw new Error('lake_state answered nothing');
    return data;
  }

  async readWeeks(from: string, team: string[]) {
    const { data, error } = await this.supabase.rpc('chapter_weeks', {
      p_from: from,
      p_team: team,
    });
    if (error) throw new SupabaseQueryError(error);
    if (!data) throw new Error('chapter_weeks answered nothing');
    return data;
  }
}

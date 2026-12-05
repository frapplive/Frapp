import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type { AppSeen } from '#domain/entities';
import type { IMemberAppSeenRepository } from '#domain/repositories/member-app-seen.repository.interface';

/** `member_app_seen` (#6611); the contract is on {@link IMemberAppSeenRepository}. */
@Injectable()
export class SupabaseMemberAppSeenRepository implements IMemberAppSeenRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async record(userId: string, seen: AppSeen): Promise<boolean> {
    // One statement, so the "already recorded today" check and the write
    // can't race another API instance (`record_member_app_seen`).
    const { data, error } = await this.supabase.rpc('record_member_app_seen', {
      p_user_id: userId,
      p_app: seen.app,
      p_platform: seen.platform,
      p_version: seen.version,
      p_build: seen.build,
    });
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }
}

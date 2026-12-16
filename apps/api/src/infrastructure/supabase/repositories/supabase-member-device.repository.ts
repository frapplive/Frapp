import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import type { DeviceSeen, MemberDeviceRow, SeenApp } from '#domain/entities';
import type { IMemberDeviceRepository } from '#domain/repositories/member-device.repository.interface';

const APPS: ReadonlySet<string> = new Set(['web', 'mobile', 'desktop']);

/** `member_devices` (#6564); the contract is on {@link IMemberDeviceRepository}. */
@Injectable()
export class SupabaseMemberDeviceRepository implements IMemberDeviceRepository {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async record(
    userId: string,
    sessionId: string,
    seen: DeviceSeen,
  ): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('record_member_device', {
      p_user_id: userId,
      p_session_id: sessionId,
      p_app: seen.app,
      p_platform: seen.platform,
      p_label: seen.label,
    });
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }

  async list(userId: string): Promise<MemberDeviceRow[]> {
    const { data, error } = await this.supabase.rpc('list_member_devices', {
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).map((row) => ({
      session_id: row.session_id,
      app: row.app && APPS.has(row.app) ? (row.app as SeenApp) : null,
      platform: row.platform,
      label: row.label,
      user_agent: row.user_agent,
      signed_in_at: row.signed_in_at,
      last_seen_at: row.last_seen_at,
    }));
  }

  async signOut(userId: string, sessionId: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('sign_out_member_device', {
      p_user_id: userId,
      p_session_id: sessionId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }

  async signOutOthers(userId: string, keepSessionId: string): Promise<number> {
    const { data, error } = await this.supabase.rpc(
      'sign_out_other_member_devices',
      { p_user_id: userId, p_keep_session_id: keepSessionId },
    );
    if (error) throw new SupabaseQueryError(error);
    return typeof data === 'number' ? data : 0;
  }
}
